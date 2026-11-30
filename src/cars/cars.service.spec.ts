import { ConflictException, NotFoundException } from '@nestjs/common';
import { CarStatus, FuelType, Transmission } from '../common/enums/car.enums';
import { CarsService } from './cars.service';
import { CarPhoto } from './entities/car-photo.entity';
import { Car } from './entities/car.entity';

let seq = 0;
const fakeId = () => `00000000-0000-4000-a000-${String(++seq).padStart(12, '0')}`;

// Minimal in-memory fakes of the TypeORM repositories the service uses.
class FakeCarRepository {
  cars: Car[] = [];
  create(dto: Partial<Car> | Partial<Car>[]): any {
    return Array.isArray(dto) ? dto.map((d) => ({ ...d })) : { ...dto };
  }
  async save(entity: any): Promise<any> {
    if (Array.isArray(entity)) return Promise.all(entity.map((e) => this.save(e)));
    if (!entity.id) {
      entity.id = fakeId();
      entity.createdAt = new Date();
      entity.updatedAt = new Date();
      this.cars.push(entity);
    }
    return entity;
  }
  async existsBy(where: Partial<Car>) { return this.cars.some((c) => c.vin === where.vin); }
  async findOneBy(where: Partial<Car>) { return this.cars.find((c) => c.id === where.id) ?? null; }
  async findOne(options: { where: { id: string } }) { return this.findOneBy(options.where); }
  async delete(id: string) {
    const before = this.cars.length;
    this.cars = this.cars.filter((c) => c.id !== id);
    return { affected: before - this.cars.length };
  }
  async count() { return this.cars.length; }
  createQueryBuilder() {
    const cars = [...this.cars];
    const qb: any = {
      andWhere: () => qb, orderBy: () => qb, skip: () => qb, take: () => qb,
      getManyAndCount: async () => [cars, cars.length],
    };
    return qb;
  }
}

class FakePhotoRepository {
  photos: CarPhoto[] = [];
  create(dto: Partial<CarPhoto>) { return { ...dto } as CarPhoto; }
  async save(entity: any): Promise<any> {
    if (Array.isArray(entity)) return Promise.all(entity.map((e) => this.save(e)));
    if (!entity.id) {
      entity.id = fakeId();
      entity.createdAt = new Date();
      this.photos.push(entity);
    }
    return entity;
  }
  async countBy(where: { carId: string }) { return this.photos.filter((p) => p.carId === where.carId).length; }
  async find(options: { where: { carId: string | unknown }; order?: unknown; take?: number }) {
    let result = this.photos.filter((p) =>
      typeof options.where.carId === 'string'
        ? p.carId === options.where.carId
        : (options.where.carId as { value?: string[] }) !== undefined &&
          (this as unknown) && true,
    );
    // findAll() passes an In([...]) operator — match by inclusion in that case
    const carIdCond = options.where.carId as unknown as { _value?: string[] } & string;
    if (typeof carIdCond !== 'string') {
      const values = (carIdCond as { _value?: string[] })._value ?? [];
      result = this.photos.filter((p) => values.includes(p.carId));
    }
    result = [...result].sort(
      (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.getTime() - b.createdAt.getTime(),
    );
    return options.take ? result.slice(0, options.take) : result;
  }
  async findOneBy(where: { id: string; carId: string }) {
    return this.photos.find((p) => p.id === where.id && p.carId === where.carId) ?? null;
  }
  async update(where: { carId: string }, partial: Partial<CarPhoto>) {
    this.photos.filter((p) => p.carId === where.carId).forEach((p) => Object.assign(p, partial));
    return { affected: 1 };
  }
  async delete(id: string) {
    this.photos = this.photos.filter((p) => p.id !== id);
    return { affected: 1 };
  }
}

const fakeFile = (name: string): Express.Multer.File =>
  ({
    filename: name, originalname: name, mimetype: 'image/png', size: 1234,
  }) as Express.Multer.File;

describe('CarsService (with mocked TypeORM repositories)', () => {
  let service: CarsService;
  let repo: FakeCarRepository;
  let photoRepo: FakePhotoRepository;

  const dto = {
    make: 'Ford', model: 'Focus', year: 2022, color: 'Red',
    vin: '1FADP3F20DL000003', price: 14000, mileage: 9000,
    fuelType: FuelType.PETROL, transmission: Transmission.MANUAL,
    status: CarStatus.AVAILABLE,
  };

  beforeEach(() => {
    seq = 0;
    repo = new FakeCarRepository();
    photoRepo = new FakePhotoRepository();
    service = new CarsService(repo as never, photoRepo as never);
  });

  it('creates a car and rejects a duplicate VIN', async () => {
    const car = await service.create(dto);
    expect(car.id).toBeDefined();
    expect((await service.findOne(car.id)).make).toBe('Ford');
    await expect(service.create(dto)).rejects.toThrow(ConflictException);
  });

  it('findAll returns paginated shape with photos array attached', async () => {
    await service.create(dto);
    const result = await service.findAll({});
    expect(result.total).toBe(1);
    expect(result.data[0].photos).toEqual([]);
  });

  it('throws NotFound for a missing car', async () => {
    await expect(
      service.findOne('00000000-0000-4000-a000-000000000099'),
    ).rejects.toThrow(NotFoundException);
  });

  it('updates and deletes a car', async () => {
    const car = await service.create(dto);
    expect((await service.update(car.id, { price: 1 })).price).toBe(1);
    await service.remove(car.id);
    await expect(service.findOne(car.id)).rejects.toThrow(NotFoundException);
  });

  describe('photos', () => {
    it('first uploaded photo becomes primary, urls are built from the filename', async () => {
      const car = await service.create(dto);
      const photos = await service.addPhotos(car.id, [fakeFile('a.png'), fakeFile('b.png')]);
      expect(photos).toHaveLength(2);
      expect(photos[0].isPrimary).toBe(true);
      expect(photos[0].url).toBe('/uploads/cars/a.png');
      expect(photos[1].isPrimary).toBe(false);
      expect((await service.findOne(car.id)).photos).toHaveLength(2);
    });

    it('setPrimaryPhoto moves the primary flag', async () => {
      const car = await service.create(dto);
      const photos = await service.addPhotos(car.id, [fakeFile('a.png'), fakeFile('b.png')]);
      const after = await service.setPrimaryPhoto(car.id, photos[1].id);
      expect(after.find((p) => p.id === photos[1].id)?.isPrimary).toBe(true);
      expect(after.find((p) => p.id === photos[0].id)?.isPrimary).toBe(false);
    });

    it('deleting the primary photo promotes the next one', async () => {
      const car = await service.create(dto);
      const photos = await service.addPhotos(car.id, [fakeFile('a.png'), fakeFile('b.png')]);
      await service.removePhoto(car.id, photos[0].id);
      const remaining = await service.findPhotos(car.id);
      expect(remaining).toHaveLength(1);
      expect(remaining[0].isPrimary).toBe(true);
    });

    it('rejects photos for a missing car and missing photos', async () => {
      await expect(
        service.addPhotos('00000000-0000-4000-a000-000000000099', [fakeFile('a.png')]),
      ).rejects.toThrow(NotFoundException);
      const car = await service.create(dto);
      await expect(
        service.removePhoto(car.id, '00000000-0000-4000-a000-000000000098'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
