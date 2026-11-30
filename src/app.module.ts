import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { CarsModule } from './cars/cars.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { envValidationSchema } from './config/env.validation';
import { HealthModule } from './health/health.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { allowUnknown: true, abortEarly: true },
    }),
    // Rate limiting: THROTTLE_LIMIT requests per minute per IP (relaxed in tests).
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: 60_000,
          limit:
            config.get<string>('NODE_ENV') === 'test'
              ? 10_000
              : config.get<number>('THROTTLE_LIMIT', 100),
        },
      ],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // Vercel Neon integration sets DATABASE_URL / POSTGRES_URL, not
        // the DB_HOST/DB_* vars. Prefer the URL when present, with SSL
        // (Neon requires TLS). Otherwise fall back to DB_HOST/DB_*.
        const url =
          config.get<string>('DATABASE_URL') ||
          config.get<string>('POSTGRES_URL');
        const host = config.get<string>('DB_HOST', 'localhost');
        const isRemote = Boolean(url) || (host !== 'localhost' && host !== '127.0.0.1');
        const common = {
          type: 'postgres' as const,
          autoLoadEntities: true,
          // Production default is OFF — schema comes from migrations.
          // The dev .env.example sets DB_SYNCHRONIZE=true for convenience.
          synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
          // Connection pool + resilience for production traffic
          extra: { max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000 },
          retryAttempts: 5,
          retryDelay: 3000,
          ...(isRemote ? { ssl: { rejectUnauthorized: false } } : {}),
        };
        if (url) return { ...common, url };
        return {
          ...common,
          host,
          port: config.get<number>('DB_PORT', 5432),
          username: config.get<string>('DB_USERNAME', 'postgres'),
          password: config.get<string>('DB_PASSWORD', 'postgres'),
          database: config.get<string>('DB_NAME', 'car_management'),
        };
      },
    }),
    UsersModule,
    AuthModule,
    CarsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Global authentication: every route needs a JWT unless @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
