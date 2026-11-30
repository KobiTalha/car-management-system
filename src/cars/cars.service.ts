import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { promises as fs } from 'fs';
import { In, Repository } from 'typeorm';
import { CarStatus, FuelType, Transmission } from '../common/enums/car.enums';
import { carPhotoPath, carPhotoUrl } from '../common/utils/file-storage';
import { CreateCarDto } from './dto/create-car.dto';
import { QueryCarDto } from './dto/query-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { CarPhoto } from './entities/car-photo.entity';
import { Car } from './entities/car.entity';

const SORTABLE = ['price', 'year', 'mileage', 'createdAt'] as const;

/** Full sample fleet (12 cars) — each entry's VIN is its identity for seeding. */
const SAMPLE_CARS: CreateCarDto[] = [
  {
    make: 'Toyota', model: 'Corolla', year: 2023, color: 'Silver',
    vin: '1HGCM82633A004352', price: 18500, mileage: 15200,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE, description: 'One owner, full service history',
  },
  {
    make: 'Tesla', model: 'Model 3', year: 2024, color: 'White',
    vin: '5YJ3E1EA7PF000001', price: 38990, mileage: 4200,
    fuelType: FuelType.ELECTRIC, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Honda', model: 'Civic', year: 2021, color: 'Blue',
    vin: '2HGFC2F59MH000002', price: 15900, mileage: 34100,
    fuelType: FuelType.PETROL, transmission: Transmission.MANUAL,
    status: CarStatus.RESERVED,
  },
  {
    make: 'BMW', model: '320i', year: 2020, color: 'Grey',
    vin: 'WBA5R7C51LFH12345', price: 28500, mileage: 28400,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE, description: 'Sport trim, sunroof, full service history',
  },
  {
    make: 'Mercedes-Benz', model: 'C-Class', year: 2023, color: 'White',
    vin: 'W1KAF4GB8PR123456', price: 42900, mileage: 9800,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Audi', model: 'A4', year: 2021, color: 'Black',
    vin: 'WAUENAF48MA123457', price: 31200, mileage: 21900,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Toyota', model: 'Camry', year: 2018, color: 'Red',
    vin: '4T1B11HK6JU123458', price: 22400, mileage: 41200,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Honda', model: 'Accord', year: 2014, color: 'Silver',
    vin: '1HGCR2F34EA123459', price: 14900, mileage: 68500,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Ford', model: 'Mustang', year: 2023, color: 'Blue',
    vin: '1FA6P8TH7P5113460', price: 38500, mileage: 7600,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE, description: '5.0 V8 GT, one owner',
  },
  {
    make: 'Hyundai', model: 'Sonata', year: 2017, color: 'White',
    vin: '5NPE34AF5HH123461', price: 16200, mileage: 52300,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Kia', model: 'Sportage', year: 2020, color: 'Grey',
    vin: 'KNDPMC3AC3L712346', price: 23900, mileage: 34800,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.AVAILABLE,
  },
  {
    make: 'Mazda', model: 'CX-5', year: 2018, color: 'Red',
    vin: 'JM3KFACM5J0123463', price: 21500, mileage: 47600,
    fuelType: FuelType.PETROL, transmission: Transmission.AUTOMATIC,
    status: CarStatus.RESERVED,
  },
];

const SAMPLE_PHOTOS: { make: string; model: string; url: string; originalName: string; mimetype: string }[] = [
  {
    make: 'Toyota', model: 'Corolla',
    url: 'https://wallpapercave.com/wp/wp14560620.jpg',
    originalName: 'toyota-corolla.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Tesla', model: 'Model 3',
    url: 'https://media.icdn.hu/content/entity/2023/01/69237/63c13ce5072002022-tesla-model-3-5.webp',
    originalName: 'tesla-model-3.webp', mimetype: 'image/webp',
  },
  {
    make: 'Honda', model: 'Civic',
    url: 'https://cdn.autoversed.com/autoversed/wp-content/uploads/2020/02/MY20-Civic-Exterior-C-768-2x-1024x590.jpg',
    originalName: 'honda-civic.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'BMW', model: '320i',
    url: 'https://autopro8.mediacdn.vn/2020/3/22/the-new-bmw-320i-sport-1-new00-custom-15848447477531660871170.jpg',
    originalName: 'bmw-320i.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Mercedes-Benz', model: 'C-Class',
    url: 'https://static0.carbuzzimages.com/wordpress/wp-content/uploads/gallery-images/original/816000/800/816879.jpg?q=50&fit=contain&w=3000&h=1999&dpr=1.5',
    originalName: 'mercedes-c-class.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Audi', model: 'A4',
    url: 'https://rpmweb.ca/imager/medias/11962679/Audi_A4_2017_c85073ba055d0868fa41442177ac469f.webp',
    originalName: 'audi-a4.webp', mimetype: 'image/webp',
  },
  {
    make: 'Toyota', model: 'Camry',
    url: 'https://img.tinxe.vn/2018/04/13/0MQViQLm/toyota-camry-2018-f70a.jpg',
    originalName: 'toyota-camry.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Honda', model: 'Accord',
    url: 'https://www.myautostrada.com/uploads/aiimg/url//2014-Honda-Accord-2_10.aiimg-w1920h1080e0-c2Z0PWpwZyZzcmN1cmw9aHR0cHMlM0ElMkYlMkZteWF1dG9zdHJhZGEudmVoaWNsZWJsYXN0ZXIuY29tJTJGdXBsb2FkcyUyRmF1dG9zJTJGMiUyRjIwMTQtSG9uZGEtQWNjb3JkLTJfMTAuanBn.webp',
    originalName: 'honda-accord.webp', mimetype: 'image/webp',
  },
  {
    make: 'Ford', model: 'Mustang',
    url: 'https://static0.carbuzzimages.com/wordpress/wp-content/uploads/gallery-images/original/915000/800/915801.jpg?w=1200&h=675&fit=crop',
    originalName: 'ford-mustang.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Hyundai', model: 'Sonata',
    url: 'https://cdn-ds.com/media/websites/1087/content/2017-Hyundai-Sonata-C_o.jpg?s=124420',
    originalName: 'hyundai-sonata.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Kia', model: 'Sportage',
    url: 'https://media-mbst-pub-ue1.s3.amazonaws.com/creatr-uploaded-images/2020-05/737ce070-92ae-11ea-94bf-36883358bdfe',
    originalName: 'kia-sportage.jpg', mimetype: 'image/jpeg',
  },
  {
    make: 'Mazda', model: 'CX-5',
    url: 'https://carblo.net/wp-content/uploads/2018/02/mazda-cx5-768x299.jpg',
    originalName: 'mazda-cx5.jpg', mimetype: 'image/jpeg',
  },
];

@Injectable()
export class CarsService implements OnModuleInit {
  private readonly logger = new Logger(CarsService.name);

  constructor(
    @InjectRepository(Car)
    private readonly carsRepository: Repository<Car>,
    @InjectRepository(CarPhoto)
    private readonly photosRepository: Repository<CarPhoto>,
  ) {}

  /** Insert sample cars the first time the app runs against an empty table. */
  async onModuleInit() {
    // Seeding is a dev convenience: on by default outside production,
    // in production only when DB_SEED=true is set explicitly.
    const seedEnabled =
      process.env.DB_SEED === 'true' ||
      (process.env.DB_SEED !== 'false' && process.env.NODE_ENV !== 'production');
    if (!seedEnabled) return;
    // Idempotent: insert any sample car missing by VIN, so a fleet that
    // was seeded with only 3 cars gets topped up to the full 12.
    for (const sample of SAMPLE_CARS) {
      if (await this.carsRepository.existsBy({ vin: sample.vin })) continue;
      try {
        await this.carsRepository.save(this.carsRepository.create(sample));
      } catch (err) {
        // One bad sample must never take the whole API down.
        if ((err as { code?: string }).code === '23505') continue;
        this.logger.warn(`Skipping sample car ${sample.make} ${sample.model}: ${(err as Error).message}`);
      }
    }
    this.logger.log(`Sample fleet ensured: ${SAMPLE_CARS.length} cars`);
    await this.seedPhotosIfEmpty();
  }

  /** One cover photo per seed car, from stable public image URLs. */
  private async seedPhotosIfEmpty() {
    const cars = await this.carsRepository.find();
    for (const car of cars) {
      const p = SAMPLE_PHOTOS.find((x) => x.make === car.make && x.model === car.model);
      if (!p) continue;
      if ((await this.photosRepository.countBy({ carId: car.id })) > 0) continue;
      try {
        await this.photosRepository.save(
          this.photosRepository.create({
            carId: car.id,
            filename: p.url.split('/').pop()?.split('?')[0] ?? p.originalName,
            originalName: p.originalName,
            mimetype: p.mimetype,
            size: 0,
            url: p.url,
            isPrimary: true,
          }),
        );
      } catch (err) {
        this.logger.warn(`Skipping cover photo for ${car.make} ${car.model}: ${(err as Error).message}`);
      }
    }
    this.logger.log('Seeded cover photos for sample cars');
  }

  async create(dto: CreateCarDto): Promise<Car> {
    if (await this.carsRepository.existsBy({ vin: dto.vin })) {
      throw new ConflictException(`A car with VIN "${dto.vin}" already exists`);
    }
    try {
      const car = await this.carsRepository.save(this.carsRepository.create(dto));
      return { ...car, photos: [] };
    } catch (err) {
      // Unique constraint race (Postgres error 23505)
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException(`A car with VIN "${dto.vin}" already exists`);
      }
      throw err;
    }
  }

  async findAll(query: QueryCarDto) {
    const qb = this.carsRepository.createQueryBuilder('car');

    if (query.search) {
      qb.andWhere(
        '(car.make ILIKE :search OR car.model ILIKE :search OR car.color ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }
    if (query.make) qb.andWhere('car.make ILIKE :make', { make: query.make });
    if (query.status) qb.andWhere('car.status = :status', { status: query.status });
    if (query.fuelType) qb.andWhere('car.fuelType = :fuelType', { fuelType: query.fuelType });
    if (query.minPrice !== undefined) qb.andWhere('car.price >= :minPrice', { minPrice: query.minPrice });
    if (query.maxPrice !== undefined) qb.andWhere('car.price <= :maxPrice', { maxPrice: query.maxPrice });

    const rawSort = query.sort ?? '-createdAt';
    const desc = rawSort.startsWith('-');
    const field = rawSort.replace(/^-/, '');
    const sortField = (SORTABLE as readonly string[]).includes(field) ? field : 'createdAt';
    qb.orderBy(`car.${sortField}`, desc ? 'DESC' : 'ASC');

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    await this.attachPhotos(data);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string): Promise<Car> {
    const car = await this.findCarOrFail(id);
    car.photos = await this.photosRepository.find({
      where: { carId: id },
      order: { isPrimary: 'DESC', createdAt: 'ASC' },
    });
    return car;
  }

  /** Existence check without loading photos (used by photo endpoints). */
  private async findCarOrFail(id: string): Promise<Car> {
    const car = await this.carsRepository.findOneBy({ id });
    if (!car) throw new NotFoundException(`Car with id "${id}" not found`);
    return car;
  }

  async update(id: string, dto: UpdateCarDto): Promise<Car> {
    const car = await this.findCarOrFail(id);
    if (dto.vin && dto.vin !== car.vin && (await this.carsRepository.existsBy({ vin: dto.vin }))) {
      throw new ConflictException(`A car with VIN "${dto.vin}" already exists`);
    }
    Object.assign(car, dto);
    const saved = await this.carsRepository.save(car);
    return this.findOne(saved.id);
  }

  async remove(id: string): Promise<void> {
    const car = await this.findOne(id); // includes photos
    // Photo rows are removed by ON DELETE CASCADE; files need manual cleanup.
    for (const photo of car.photos ?? []) {
      await this.deletePhotoFile(photo.filename);
    }
    await this.carsRepository.delete(id);
  }

  // ---------- Car photos ----------

  /** Records files already saved to disk by multer and returns all of the car's photos. */
  async addPhotos(carId: string, files: Express.Multer.File[]): Promise<CarPhoto[]> {
    await this.findCarOrFail(carId);
    if (!files?.length) {
      throw new BadRequestException('No files received — send images in the "files" form field');
    }
    const existingCount = await this.photosRepository.countBy({ carId });
    const photos = files.map((file, i) =>
      this.photosRepository.create({
        carId,
        filename: file.filename,
        originalName: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        url: carPhotoUrl(file.filename),
        // The first photo a car ever gets becomes its cover photo.
        isPrimary: existingCount === 0 && i === 0,
      }),
    );
    await this.photosRepository.save(photos);
    return this.findPhotos(carId);
  }

  async findPhotos(carId: string): Promise<CarPhoto[]> {
    await this.findCarOrFail(carId);
    return this.photosRepository.find({
      where: { carId },
      order: { isPrimary: 'DESC', createdAt: 'ASC' },
    });
  }

  async setPrimaryPhoto(carId: string, photoId: string): Promise<CarPhoto[]> {
    const photo = await this.findPhotoOrFail(carId, photoId);
    await this.photosRepository.update({ carId }, { isPrimary: false });
    photo.isPrimary = true;
    await this.photosRepository.save(photo);
    return this.findPhotos(carId);
  }

  async removePhoto(carId: string, photoId: string): Promise<void> {
    const photo = await this.findPhotoOrFail(carId, photoId);
    await this.photosRepository.delete(photo.id);
    await this.deletePhotoFile(photo.filename);
    // Keep a cover photo: promote the oldest remaining one if we deleted the primary.
    if (photo.isPrimary) {
      const [next] = await this.photosRepository.find({
        where: { carId }, order: { createdAt: 'ASC' }, take: 1,
      });
      if (next) {
        next.isPrimary = true;
        await this.photosRepository.save(next);
      }
    }
  }

  private async findPhotoOrFail(carId: string, photoId: string): Promise<CarPhoto> {
    await this.findCarOrFail(carId);
    const photo = await this.photosRepository.findOneBy({ id: photoId, carId });
    if (!photo) {
      throw new NotFoundException(`Photo "${photoId}" not found for car "${carId}"`);
    }
    return photo;
  }

  private async attachPhotos(cars: Car[]): Promise<void> {
    if (!cars.length) return;
    const photos = await this.photosRepository.find({
      where: { carId: In(cars.map((c) => c.id)) },
      order: { isPrimary: 'DESC', createdAt: 'ASC' },
    });
    for (const car of cars) {
      car.photos = photos.filter((p) => p.carId === car.id);
    }
  }

  private async deletePhotoFile(filename: string): Promise<void> {
    try {
      await fs.unlink(carPhotoPath(filename));
    } catch {
      // File already gone — the database row is the source of truth.
      this.logger.warn(`Photo file "${filename}" was already missing on disk`);
    }
  }
}
