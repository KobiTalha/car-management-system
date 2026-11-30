import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { CarStatus, FuelType, Transmission } from '../../common/enums/car.enums';

export class CreateCarDto {
  @ApiProperty({ example: 'Toyota' })
  @IsString()
  @IsNotEmpty()
  make: string;

  @ApiProperty({ example: 'Corolla' })
  @IsString()
  @IsNotEmpty()
  model: string;

  @ApiProperty({ example: 2023 })
  @IsInt()
  @Min(1886)
  @Max(new Date().getFullYear() + 1)
  year: number;

  @ApiProperty({ example: 'Silver' })
  @IsString()
  @IsNotEmpty()
  color: string;

  @ApiProperty({ example: '1HGCM82633A004352' })
  @IsString()
  @Length(11, 17)
  vin: string;

  @ApiProperty({ example: 18500 })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiProperty({ example: 15200 })
  @IsNumber()
  @Min(0)
  mileage: number;

  @ApiProperty({ enum: FuelType, example: FuelType.PETROL })
  @IsEnum(FuelType)
  fuelType: FuelType;

  @ApiProperty({ enum: Transmission, example: Transmission.AUTOMATIC })
  @IsEnum(Transmission)
  transmission: Transmission;

  @ApiPropertyOptional({ enum: CarStatus, default: CarStatus.AVAILABLE })
  @IsOptional()
  @IsEnum(CarStatus)
  status?: CarStatus = CarStatus.AVAILABLE;

  @ApiPropertyOptional({ example: 'One owner, full service history' })
  @IsOptional()
  @IsString()
  description?: string;
}
