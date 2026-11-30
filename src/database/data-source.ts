import 'dotenv/config';
import { DataSource } from 'typeorm';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { CarPhoto } from '../cars/entities/car-photo.entity';
import { Car } from '../cars/entities/car.entity';
import { User } from '../users/entities/user.entity';

// Used by the TypeORM CLI for migrations (npm run migration:*).
// The Nest app itself configures its connection in app.module.ts.
export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  username: process.env.DB_USERNAME ?? 'postgres',
  password: process.env.DB_PASSWORD ?? 'postgres',
  database: process.env.DB_NAME ?? 'car_management',
  entities: [Car, CarPhoto, User, RefreshToken],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
});
