import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';
import { uploadRoot } from './common/utils/file-storage';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);
  const isProduction = config.get<string>('NODE_ENV') === 'production';

  // Security headers (XSS, clickjacking, MIME sniffing, ...)
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Seeded photos come from remote HTTPS image hosts; other CSP directives stay strict.
    contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'https:'] } },
  }));

  // Correlation id on every request — also used in error responses and logs.
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    req.requestId = (req.headers['x-request-id'] as string) ?? randomUUID();
    res.setHeader('x-request-id', req.requestId);
    next();
  });

  // Behind a reverse proxy (nginx) in production — trust X-Forwarded-* headers.
  if (isProduction) app.set('trust proxy', 1);

  // Serve uploaded files (car photos) at /uploads/...
  app.useStaticAssets(join(process.cwd(), uploadRoot()), { prefix: '/uploads/' });

  // Browser dashboard (public/index.html) at http://localhost:<PORT>/
  app.useStaticAssets(join(process.cwd(), 'public'));

  app.setGlobalPrefix('api');
  app.enableShutdownHooks(); // graceful shutdown: closes DB pool on SIGTERM

  // CORS: explicit origins in production (CORS_ORIGIN=https://app.example.com,...),
  // permissive in development.
  const corsOrigin = config.get<string>('CORS_ORIGIN');
  app.enableCors({
    origin: corsOrigin ? corsOrigin.split(',').map((o) => o.trim()) : !isProduction,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger is a dev tool: off in production unless explicitly enabled.
  const swaggerEnabled =
    config.get<string>('SWAGGER_ENABLED') === 'true' ||
    (!isProduction && config.get<string>('SWAGGER_ENABLED') !== 'false');
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Car Management System')
      .setDescription('API for managing cars — create, list, filter, update and delete cars')
      .setVersion('1.0')
      .addTag('cars')
      .addTag('auth')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
  const logger = new Logger('Bootstrap');
  logger.log(`🚗 Car Management API (${config.get<string>('NODE_ENV')}) on http://localhost:${port}/api`);
  if (swaggerEnabled) logger.log(`📖 Swagger docs: http://localhost:${port}/api/docs`);
}
bootstrap();
