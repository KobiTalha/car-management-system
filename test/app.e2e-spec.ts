import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { join } from 'path';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { CarsService } from '../src/cars/cars.service';
import { UsersService } from '../src/users/users.service';

/**
 * E2E tests run against a REAL PostgreSQL database.
 * Start one first:  docker compose up -d db
 * Connection comes from .env / DB_* env vars (defaults: localhost:5432,
 * user/pass postgres/postgres, database car_management).
 * The cars and users tables are emptied and re-seeded at the start.
 */
describe('Cars + Auth API (e2e, PostgreSQL)', () => {
  let app: NestExpressApplication;
  let adminToken: string;
  let userToken: string;

  const login = async (email: string, password: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    // Same static-file setup as main.ts (bootstrap is not used in tests)
    app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    // One TRUNCATE ... CASCADE for all tables (car_photos has an FK to cars)
    await app.get(DataSource).query('TRUNCATE TABLE refresh_tokens, car_photos, cars, users CASCADE');
    await app.get(UsersService).onModuleInit(); // seed admin + demo user
    await app.get(CarsService).onModuleInit(); // seed 3 sample cars

    adminToken = await login('admin@example.com', 'Admin123!');
    userToken = await login('user@example.com', 'User123!');
  });

  afterAll(() => app.close());

  it('GET /api/health is public and reports the database as up', () => {
    return request(app.getHttpServer()).get('/api/health').expect(200)
      .expect((res) => {
        expect(res.body.status).toBe('ok');
        expect(res.body.info.database.status).toBe('up');
      });
  });

  it('errors have the consistent production shape', () => {
    return request(app.getHttpServer()).get('/api/cars/00000000-0000-4000-a000-000000000099/photos')
      .expect(404)
      .expect((res) => {
        expect(res.body).toEqual(expect.objectContaining({
          statusCode: 404, error: 'Not Found', path: expect.any(String), timestamp: expect.any(String),
        }));
      });
  });

  it('GET /api/cars is public and returns the seeded cars', () => {
    return request(app.getHttpServer()).get('/api/cars').expect(200)
      .expect((res) => expect(res.body.total).toBe(3));
  });

  it('GET /api/cars?make=Toyota filters in the database', () => {
    return request(app.getHttpServer()).get('/api/cars?make=Toyota').expect(200)
      .expect((res) => expect(res.body.total).toBe(1));
  });

  describe('Auth', () => {
    it('login returns a token and a user without the password hash', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'admin@example.com', password: 'Admin123!' })
        .expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user).toEqual(
        expect.objectContaining({ email: 'admin@example.com', role: 'admin' }),
      );
      expect(res.body.user.password).toBeUndefined();
    });

    it('login with a wrong password returns 401', () => {
      return request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'admin@example.com', password: 'nope-nope' })
        .expect(401);
    });

    it('register creates a new user, duplicate email returns 409', async () => {
      const payload = { name: 'Jane', email: 'jane@example.com', password: 'Password123!' };
      const res = await request(app.getHttpServer()).post('/api/auth/register').send(payload).expect(201);
      expect(res.body.user.role).toBe('user');
      await request(app.getHttpServer()).post('/api/auth/register').send(payload).expect(409);
    });

    it('GET /api/auth/me needs a token and returns the current user', async () => {
      await request(app.getHttpServer()).get('/api/auth/me').expect(401);
      const res = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
      expect(res.body.email).toBe('user@example.com');
    });

    it('refresh rotates tokens: old refresh dies, logout revokes', async () => {
      const first = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'user@example.com', password: 'User123!' })
        .expect(200);
      expect(first.body.refreshToken).toEqual(expect.any(String));
      expect(first.body.tokenType).toBe('Bearer');

      const rotated = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: first.body.refreshToken })
        .expect(200);
      expect(rotated.body.refreshToken).not.toBe(first.body.refreshToken);

      // Reusing the rotated-out token is rejected
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: first.body.refreshToken })
        .expect(401);

      // The new access token works, and logout kills the new refresh token
      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${rotated.body.accessToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/auth/logout')
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(204);
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(401);
    });

    it('a garbage token returns 401', () => {
      return request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not-a-real-token')
        .expect(401);
    });
  });

  describe('Protected car writes', () => {
    const newCar = {
      make: 'BMW', model: 'X5', year: 2023, color: 'Black',
      vin: '5UXCR6C50P9A00004', price: 55000, mileage: 8000,
      fuelType: 'diesel', transmission: 'automatic',
    };
    let createdId: string;

    it('POST /api/cars without a token returns 401', () => {
      return request(app.getHttpServer()).post('/api/cars').send(newCar).expect(401);
    });

    it('POST /api/cars with a user token creates the car; duplicate VIN returns 409', async () => {
      const created = await request(app.getHttpServer())
        .post('/api/cars')
        .set('Authorization', `Bearer ${userToken}`)
        .send(newCar)
        .expect(201);
      createdId = created.body.id;
      expect(created.body.price).toBe(55000);

      await request(app.getHttpServer())
        .post('/api/cars')
        .set('Authorization', `Bearer ${userToken}`)
        .send(newCar)
        .expect(409);
    });

    it('PATCH /api/cars/:id with a token updates the car', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/cars/${createdId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ price: 52900 })
        .expect(200);
      expect(res.body.price).toBe(52900);
    });

    it('DELETE /api/cars/:id as a regular user returns 403, as admin returns 204', async () => {
      await request(app.getHttpServer())
        .delete(`/api/cars/${createdId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/api/cars/${createdId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
      await request(app.getHttpServer()).get(`/api/cars/${createdId}`).expect(404);
    });
  });


  describe('Car photos', () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64',
    );
    let carId: string;
    let photoIds: string[] = [];
    let photoUrls: string[] = [];

    beforeAll(async () => {
      const res = await request(app.getHttpServer()).get('/api/cars?make=Toyota').expect(200);
      carId = res.body.data[0].id;
    });

    it('upload without a token returns 401', () => {
      return request(app.getHttpServer())
        .post(`/api/cars/${carId}/photos`)
        .attach('files', png, 'front.png')
        .expect(401);
    });

    it('uploads 2 photos: first becomes primary, files are served statically', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/cars/${carId}/photos`)
        .set('Authorization', `Bearer ${userToken}`)
        .attach('files', png, 'front.png')
        .attach('files', png, 'rear.png')
        .expect(201);
      expect(res.body).toHaveLength(2);
      expect(res.body[0].isPrimary).toBe(true);
      expect(res.body[0].url).toMatch(/^\/uploads\/cars\/.+\.png$/);
      photoIds = res.body.map((p: { id: string }) => p.id);
      photoUrls = res.body.map((p: { url: string }) => p.url);

      // The uploaded file is actually served
      const fileRes = await request(app.getHttpServer()).get(photoUrls[0]).expect(200);
      expect(fileRes.headers['content-type']).toMatch(/image\/png/);

      // And the car now includes its photos
      const car = await request(app.getHttpServer()).get(`/api/cars/${carId}`).expect(200);
      expect(car.body.photos).toHaveLength(2);
    });

    it('rejects a non-image upload with 400', () => {
      return request(app.getHttpServer())
        .post(`/api/cars/${carId}/photos`)
        .set('Authorization', `Bearer ${userToken}`)
        .attach('files', Buffer.from('not an image'), { filename: 'notes.txt', contentType: 'text/plain' })
        .expect(400);
    });

    it('PATCH primary moves the cover flag', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/cars/${carId}/photos/${photoIds[1]}/primary`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
      expect(res.body.find((p: { id: string }) => p.id === photoIds[1]).isPrimary).toBe(true);
      expect(res.body.find((p: { id: string }) => p.id === photoIds[0]).isPrimary).toBe(false);
    });

    it('DELETE removes the photo row and its file from disk', async () => {
      await request(app.getHttpServer())
        .delete(`/api/cars/${carId}/photos/${photoIds[0]}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(204);
      await request(app.getHttpServer()).get(photoUrls[0]).expect(404);
      const list = await request(app.getHttpServer()).get(`/api/cars/${carId}/photos`).expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('photo of another car returns 404', async () => {
      const other = await request(app.getHttpServer()).get('/api/cars?make=Tesla').expect(200);
      await request(app.getHttpServer())
        .delete(`/api/cars/${other.body.data[0].id}/photos/${photoIds[1]}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(404);
    });
  });

  it('POST /api/cars rejects invalid payloads', () => {
    return request(app.getHttpServer())
      .post('/api/cars')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ make: 'BMW' })
      .expect(400);
  });
});
