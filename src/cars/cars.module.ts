import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CarsController } from './cars.controller';
import { CarsService } from './cars.service';
import { CarPhoto } from './entities/car-photo.entity';
import { Car } from './entities/car.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Car, CarPhoto])],
  controllers: [CarsController],
  providers: [CarsService],
  exports: [CarsService, TypeOrmModule],
})
export class CarsModule {}
