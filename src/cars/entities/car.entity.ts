import { ApiProperty } from '@nestjs/swagger';
import {
  Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { CarStatus, FuelType, Transmission } from '../../common/enums/car.enums';
import { CarPhoto } from './car-photo.entity';

@Entity('cars')
export class Car {
  @ApiProperty({ example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 'Toyota' })
  @Column()
  make: string;

  @ApiProperty({ example: 'Corolla' })
  @Column()
  model: string;

  @ApiProperty({ example: 2023 })
  @Column({ type: 'int' })
  year: number;

  @ApiProperty({ example: 'Silver' })
  @Column()
  color: string;

  @ApiProperty({ example: '1HGCM82633A004352', description: 'Unique VIN' })
  @Column({ unique: true, length: 17 })
  vin: string;

  @ApiProperty({ example: 18500 })
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    // Postgres returns DECIMAL as a string — convert it back to a number.
    transformer: { to: (v: number) => v, from: (v: string) => (v === null ? v : parseFloat(v)) },
  })
  price: number;

  @ApiProperty({ example: 15200 })
  @Column({ type: 'int' })
  mileage: number;

  @ApiProperty({ enum: FuelType, example: FuelType.PETROL })
  @Column({ type: 'enum', enum: FuelType })
  fuelType: FuelType;

  @ApiProperty({ enum: Transmission, example: Transmission.AUTOMATIC })
  @Column({ type: 'enum', enum: Transmission })
  transmission: Transmission;

  @ApiProperty({ enum: CarStatus, example: CarStatus.AVAILABLE })
  @Column({ type: 'enum', enum: CarStatus, default: CarStatus.AVAILABLE })
  status: CarStatus;

  @ApiProperty({ example: 'One owner, full service history', required: false })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({ type: () => [CarPhoto] })
  @OneToMany(() => CarPhoto, (photo) => photo.car, { cascade: true })
  photos: CarPhoto[];

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
