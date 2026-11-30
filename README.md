# 🚗 Car Management System — Production-Ready NestJS API

A complete, **production-hardened** REST API for managing cars, built with
**NestJS + TypeScript + TypeORM + PostgreSQL**, with **JWT authentication (access + rotating
refresh tokens) and role-based access**, security headers, rate limiting, validated
configuration, health checks, migrations, Docker + nginx deployment and CI.

Data is stored in a **real PostgreSQL database** — no in-memory store. Cars survive restarts,
and all filtering/search/sorting/pagination runs as SQL in Postgres.

## Features

- **Full CRUD** for cars: create, list, get by id, update, delete
- **PostgreSQL persistence** via TypeORM (`cars` table, UUID primary keys,
  native Postgres `enum` types, `DECIMAL` price, unique VIN constraint)
- **Search, filtering, sorting & pagination** executed in SQL
  (`search`, `make`, `status`, `fuelType`, `minPrice`, `maxPrice`, `sort`, `page`, `limit`)
- **Validation** with `class-validator` (invalid payloads return `400`)
- **VIN uniqueness** — checked in the service *and* enforced by a DB unique constraint (`409 Conflict`)
- **Production hardening**: env validation (the app refuses to start with a bad/prod-unsafe
  config), Helmet security headers, CORS allowlist, global + auth rate limiting, consistent
  error format with request ids, request logging, graceful shutdown, DB connection pooling
- **Health checks**: `GET /api/health` (Terminus) verifies PostgreSQL is actually answering
- **Refresh tokens**: short-lived access tokens (15 min) + rotating refresh tokens (7 days),
  stored as SHA-256 hashes in Postgres, revocable via logout
- **Car photo uploads**: multipart upload (up to 5 images, 5 MB each, images only), stored on disk, served statically, with a primary/cover photo per car
- **JWT authentication**: register / login, bcrypt-hashed passwords, bearer tokens (`@nestjs/jwt` + Passport)
- **Role-based access**: `admin` and `user` roles — reading cars is public, creating/updating needs a login, deleting needs an admin
- **Auto-seed**: 3 sample cars and 2 demo accounts are inserted on first startup when the tables are empty (`DB_SEED=false` to disable)
- **Migrations** support via the TypeORM CLI (production path, see below)
- **Swagger / OpenAPI docs** at `/api/docs`
- **Unit tests** (service with a mocked repository) and **e2e tests** (against real Postgres)
- **Docker Compose** for PostgreSQL (and optionally the API itself)

## Browser dashboard

A dashboard ships with the project in `public/` and is served by the API itself —
no separate frontend to run:

```bash
npm run start:dev    # then open http://localhost:3000/
```

- Browse and search the live fleet (search, make, status, fuel, max price) straight from
  `GET /api/cars`, with fleet stats and each car's cover photo
- Click a car for full specs and its photo gallery
- **Sign in** with the same JWT accounts as the API (demo buttons included on the login form):
  guests can view; signed-in users can add/edit cars and upload photos; the **Delete car**
  button appears only for admins, and the API enforces that with `403` regardless
- The dashboard is plain HTML/JS with no build step. Its script lives in
  `public/dashboard.js` (external file) so it works under the production Content
  Security Policy set by Helmet

## Quick start

### 1. Start PostgreSQL

With Docker (easiest):

```bash
docker compose up -d db
```

No Docker? Any local/remote Postgres works — just point the `.env` values below at it
and create an empty database named `car_management`.

### 2. Configure and run the API

```bash
cp .env.example .env     # defaults match docker-compose.yml
npm install
npm run start:dev
```

On first run TypeORM creates the `cars` table automatically
(`DB_SYNCHRONIZE=true`, development mode) and the sample cars are seeded.

- API base: http://localhost:3000/api
- Health check: http://localhost:3000/api/health
- Swagger docs: http://localhost:3000/api/docs

### Or run everything in Docker

```bash
docker compose up --build
```

## Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | API port |
| `DB_HOST` | `localhost` | PostgreSQL host (`db` inside Docker Compose) |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_USERNAME` | `postgres` | DB user |
| `DB_PASSWORD` | `postgres` | DB password |
| `DB_NAME` | `car_management` | Database name |
| `DB_SYNCHRONIZE` | `false` (code) / `true` (.env.example) | Auto-create schema from entities — **dev only**; production uses migrations |
| `DB_SEED` | auto | Seed sample cars + demo accounts. On outside production by default; in production only when explicitly `true` |
| `JWT_SECRET` | `dev-only-secret-...` | Signs JWTs. In production the app **refuses to start** without a ≥32-char, non-default secret |
| `JWT_EXPIRES_IN` | `15m` | Access token lifetime |
| `REFRESH_TOKEN_EXPIRES_DAYS` | `7` | Refresh token lifetime (rotated on every use) |
| `CORS_ORIGIN` | _(all, dev)_ | Comma-separated allowed origins — set explicitly in production |
| `SWAGGER_ENABLED` | auto | Swagger on outside production, off in production unless `true` |
| `THROTTLE_LIMIT` | `100` | Global requests/minute/IP (auth endpoints: 10/min) |
| `UPLOAD_DIR` | `uploads` | Where uploaded photos are stored (served at `/uploads/...`) |

## Production deployment

### Checklist

1. `NODE_ENV=production`
2. `JWT_SECRET` = long random value (≥32 chars) — the app **refuses to start** in production
   with the dev default, a short secret, or none:
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
3. `DB_SYNCHRONIZE=false` and `DB_SEED=false` (the production compose file enforces both)
4. Run migrations: `npm run migration:run`
5. `CORS_ORIGIN=https://your-frontend.example` (explicit origins, no wildcard)
6. Terminate HTTPS at the proxy (nginx config included) — tokens travel in headers

### Deploying to Vercel (serverless)

The repo ships with `api/index.ts` + `vercel.json`, so the same NestJS app runs
as a single Vercel serverless function (all routes, including the dashboard,
are served by it — no separate frontend to deploy).

```bash
# 1. Create a free PostgreSQL database (e.g. Neon — neon.tech — free tier)
#    and run the migrations against it once:
#    DATABASE_URL=postgres://... npm run migration:run
# 2. In the Vercel project, set these environment variables (Production):
#    NODE_ENV=production
#    JWT_SECRET=<long random value, >= 32 chars>
#    DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME  (from Neon)
#    DB_SYNCHRONIZE=false   DB_SEED=false   CORS_ORIGIN=https://<your-app>.vercel.app
# 3. Deploy (import the GitHub repo in Vercel, or `vercel --prod`).
```

> ⚠️ The app **cannot boot without PostgreSQL** — TypeORM retries the
> connection and the function returns 500 until the DB env vars point at a
> real database. Photo uploads are also not persisted on Vercel (serverless
> filesystem is ephemeral); for uploads in production, move storage to S3 or
> Vercel Blob — the photo endpoints stay the same, only the storage layer
> changes.

### With Docker Compose (Postgres + API + nginx)

```bash
cp .env.example .env        # set the production values from the checklist
docker compose -f docker-compose.prod.yml up -d db
docker compose -f docker-compose.prod.yml run --rm api npm run migration:run
docker compose -f docker-compose.prod.yml up -d --build
# API is served through nginx on port 80; Postgres and the API port are not published.
```

### Without Docker

```bash
npm ci && npm run build
NODE_ENV=production npm run migration:run
NODE_ENV=production npm run start:prod
```

### What production mode changes

| Concern | Development | Production |
|---|---|---|
| Schema | `DB_SYNCHRONIZE=true` (from .env.example) | Migrations only |
| Seeding | Sample cars + demo accounts | Off (unless `DB_SEED=true`) |
| Swagger | On at `/api/docs` | Off (unless `SWAGGER_ENABLED=true`) |
| CORS | All origins | `CORS_ORIGIN` allowlist only |
| JWT secret | Dev default allowed | ≥32 chars, non-default, required |
| Proxy headers | — | `trust proxy` enabled (behind nginx) |

### Operations

- **Health:** `GET /api/health` → `{status:"ok", info:{database:{status:"up"}}}` (503 if the
  DB is down). The Docker image also has a `HEALTHCHECK` on this endpoint.
- **Errors:** every error has the same shape —
  `{statusCode, error, message, path, requestId, timestamp}` — and the same `x-request-id`
  is returned as a response header for log correlation. 5xx details are logged, never leaked.
- **Rate limiting:** 100 req/min/IP globally (`THROTTLE_LIMIT`), 10/min on auth endpoints;
  excess returns `429`. nginx adds a second layer in the production stack.
- **Logging:** one line per request (method, path, status, duration) plus Nest logs.
- **Shutdown:** graceful — SIGTERM closes the HTTP server and the DB pool cleanly.
- **CI:** `.github/workflows/ci.yml` runs build + unit + e2e tests (with a Postgres service)
  and builds the production Docker image on every push/PR.

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Register a new account → returns access + refresh tokens |
| POST | `/api/auth/login` | Login → returns access + refresh tokens |
| POST | `/api/auth/refresh` | Rotate a refresh token → new token pair (old one dies) |
| POST | `/api/auth/logout` | Revoke a refresh token (`204`) |
| GET | `/api/auth/me` | Current user (🔐) |
| POST | `/api/cars/:id/photos` | Upload 1–5 photos (🔐, multipart `files`) |
| GET | `/api/cars/:id/photos` | List a car's photos (🌍, primary first) |
| PATCH | `/api/cars/:id/photos/:photoId/primary` | Set the cover photo (🔐) |
| DELETE | `/api/cars/:id/photos/:photoId` | Delete a photo + its file (🔐) |
| POST | `/api/cars` | Create a car (🔐) |
| GET | `/api/cars` | List cars (filter / search / sort / paginate) |
| GET | `/api/cars/:id` | Get one car (UUID) |
| PATCH | `/api/cars/:id` | Update a car (🔐) |
| DELETE | `/api/cars/:id` | Delete a car (`204`) (👑 admin) |

## Authentication

Auth is global: **every route needs a JWT unless it is marked public.**

| Route | Access |
|---|---|
| `GET /api/health`, `GET /api/cars`, `GET /api/cars/:id` | 🌍 Public |
| `POST /api/auth/register`, `POST /api/auth/login` | 🌍 Public |
| `GET /api/auth/me` | 🔐 Any logged-in user |
| `POST /api/cars`, `PATCH /api/cars/:id` | 🔐 Any logged-in user |
| `DELETE /api/cars/:id` | 👑 Admin only (`403` for regular users) |

### Demo accounts (seeded on first startup)

| Email | Password | Role |
|---|---|---|
| `admin@example.com` | `Admin123!` | admin |
| `user@example.com` | `User123!` | user |

> ⚠️ Change these in production, and set a long random `JWT_SECRET`.

### Flow

```bash
# 1. Register (or use a demo account) — role is always "user", it can't be set from the request
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Jane","email":"jane@example.com","password":"Password123!"}'

# 2. Login → returns { accessToken, user } (password hash is never returned)
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"Admin123!"}'

# 3. Call protected routes with the token
curl http://localhost:3000/api/auth/me -H "Authorization: Bearer <accessToken>"
```

Passwords must be at least 8 characters. Access tokens expire after `JWT_EXPIRES_IN`
(default `15m`); refresh tokens last `REFRESH_TOKEN_EXPIRES_DAYS` (default 7) and **rotate on
every use** — presenting an old one returns `401`. Only the SHA-256 hash of each refresh token
is stored (table `refresh_tokens`), and `POST /api/auth/logout` revokes it.
In Swagger (`/api/docs`), click **Authorize** and paste the token to try protected routes.

### Example — create a car (needs a token)

```bash
curl -X POST http://localhost:3000/api/cars \
  -H "Authorization: Bearer <accessToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "make": "Toyota", "model": "Corolla", "year": 2023, "color": "Silver",
    "vin": "1HGCM82633A004352", "price": 18500, "mileage": 15200,
    "fuelType": "petrol", "transmission": "automatic", "status": "available"
  }'
```

### Example — filter cars

```
GET /api/cars?make=Toyota&maxPrice=20000&sort=-price&page=1&limit=10
```


## Car photos

```bash
# Upload (auth required) — form field name is "files", up to 5 images at once
curl -X POST http://localhost:3000/api/cars/<car-id>/photos \
  -H "Authorization: Bearer <accessToken>" \
  -F "files=@front.jpg" -F "files=@rear.png"

# Response: photo records with a ready-to-use url, e.g. /uploads/cars/<uuid>.jpg
# Open http://localhost:3000/uploads/cars/<uuid>.jpg to view the image.
```

Rules:

- **Formats:** `image/jpeg`, `image/png`, `image/webp`, `image/gif` — anything else returns `400`
- **Size:** max **5 MB** per file, max **5 files** per request
- **Storage:** files on disk in `UPLOAD_DIR/cars` (default `uploads/cars`, a Docker volume in Compose);
  metadata (url, filename, original name, size, mimetype, `isPrimary`, `carId`) in the Postgres `car_photos` table
- **Primary photo:** the first photo uploaded becomes the cover (`isPrimary`); change it with
  `PATCH /cars/:id/photos/:photoId/primary`. Deleting the primary promotes the oldest remaining photo.
- **Cleanup:** deleting a photo — or the whole car — also deletes the file from disk
- Cars returned by `GET /cars` and `GET /cars/:id` include their `photos` array

> Note: file type is checked from the upload's mimetype/extension. For untrusted public uploads,
> add content sniffing (e.g. `file-type`) and virus scanning, or move storage to S3 — the
> `CarPhoto` entity and API stay the same, only the storage layer changes.

## Car fields / `cars` table

`id` (UUID, PK), `make`, `model`, `year`, `color`, `vin` (unique, 11–17 chars),
`price` (DECIMAL), `mileage`, `fuelType` (`petrol | diesel | electric | hybrid | cng`),
`transmission` (`manual | automatic`),
`status` (`available | sold | reserved | in_maintenance`), `description` (nullable),
`photos` (from `car_photos`), `createdAt`, `updatedAt`

`car_photos` table: `id` (UUID, PK), `carId` (FK → cars, `ON DELETE CASCADE`), `url`,
`filename`, `originalName`, `mimetype`, `size`, `isPrimary`, `createdAt`

## Tests

```bash
npm test          # unit tests (mocked repositories, no DB needed) — 15 tests
docker compose up -d db
npm run test:e2e  # e2e tests against real PostgreSQL (tables are truncated + re-seeded) — 21 tests
npm run build     # production build
```

## Project structure

```
src/
├── main.ts                    # bootstrap, ValidationPipe, Swagger (+ Bearer auth)
├── app.module.ts              # ConfigModule + TypeOrmModule (Postgres) + CarsModule
├── app.controller.ts          # GET /health
├── common/enums/              # CarStatus, FuelType, Transmission
├── database/
│   ├── data-source.ts         # TypeORM CLI / migrations connection
│   └── migrations/            # Cars, Users, CarPhotos, RefreshTokens migrations
├── config/                    # Joi env validation (app won't start on bad config)
├── health/                    # GET /health (Terminus + DB ping)
├── common/
│   ├── decorators/            # @Public, @Roles, @CurrentUser
│   ├── filters/               # global exception filter (consistent error shape)
│   ├── interceptors/          # request logging
│   └── guards/                # global JwtAuthGuard + RolesGuard + ThrottlerGuard
├── users/                     # User @Entity('users'), UsersService (bcrypt, seeding)
├── auth/                      # register / login / refresh / logout / me, JwtStrategy, RefreshToken entity
└── cars/
    ├── cars.module.ts         # TypeOrmModule.forFeature([Car])
    ├── cars.controller.ts     # REST endpoints
    ├── cars.service.ts        # Repository<Car> queries + seeding
    ├── cars.service.spec.ts   # unit tests
    ├── multer.config.ts       # image-only, 5 MB, disk storage for photos
    ├── dto/                   # create / update / query DTOs with validation
    └── entities/car.entity.ts # @Entity('cars') — the Postgres table mapping
docker-compose.yml             # PostgreSQL 16 (+ optional API service)
Dockerfile                     # API image
test/                          # e2e tests (real Postgres)
```

## Compatibility note

This project uses NestJS 11 (CommonJS), so the database packages are pinned to
matching versions: `@nestjs/typeorm@^11`, `@nestjs/config@^4`, `@nestjs/jwt@^11`, `@nestjs/passport@^11`, `typeorm@^0.3`.
Don't upgrade those three to their NestJS 12 / ESM-only majors without also
upgrading Nest itself.

## Next steps (easy upgrades)

- **Cloud storage:** swap local disk storage for S3 (multer-s3) behind the same photo endpoints.
- **Password reset:** email-based reset flow with a one-time token (refresh-token sessions and revocation are already in place to build on).
- **Relations:** add `Owner` / `ServiceRecord` entities with `@ManyToOne` relations.
