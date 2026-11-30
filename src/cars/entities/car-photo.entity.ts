import { ApiProperty } from '@nestjs/swagger';
import {
  Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Car } from './car.entity';

@Entity('car_photos')
export class CarPhoto {
  @ApiProperty({ example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: '/uploads/cars/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.jpg' })
  @Column()
  url: string;

  @ApiProperty({ example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.jpg', description: 'Name on disk' })
  @Column()
  filename: string;

  @ApiProperty({ example: 'front-view.jpg', description: 'Name the user uploaded' })
  @Column()
  originalName: string;

  @ApiProperty({ example: 'image/jpeg' })
  @Column()
  mimetype: string;

  @ApiProperty({ example: 245812, description: 'Size in bytes' })
  @Column({ type: 'int' })
  size: number;

  @ApiProperty({ example: true, description: 'Primary (cover) photo of the car' })
  @Column({ default: false })
  isPrimary: boolean;

  @ManyToOne(() => Car, (car) => car.photos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'carId' })
  car: Car;

  @Column({ type: 'uuid' })
  carId: string;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;
}
