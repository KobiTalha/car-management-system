import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from '../src/app.module';
import { uploadRoot } from '../src/common/utils/file-storage';

/**
 * Vercel serverless entry point (`api/index.ts`).
 *
 * The same Nest application as `src/main.ts`, but without `app.listen()`:
 * the Express instance is cached between invocations and handed to Vercel.
 * All routes (including `/api/*` via `vercel.json` rewrites) are served by
 * this single function.
 *
 * Requires a reachable PostgreSQL database (DB_HOST/DB_PORT/DB_USERNAME/
 * DB_PASSWORD/DB_NAME env vars) — without one the app cannot boot and the
 * function returns 500. Photo uploads are not persisted on Vercel (the
 * serverless filesystem is ephemeral); use S3/Vercel Blob for uploads.
 */
let cachedServer: any;

async function createServer() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Seeded photos come from remote HTTPS image hosts; other CSP directives stay strict.
    contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'https:'] } },
  }));

  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    req.requestId = (req.headers['x-request-id'] as string) ?? randomUUID();
    res.setHeader('x-request-id', req.requestId);
    next();
  });

  // Running behind Vercel's proxy — trust X-Forwarded-* headers.
  app.set('trust proxy', 1);

  // Serve uploaded files (car photos) at /uploads/... when present.
  app.useStaticAssets(join(process.cwd(), uploadRoot()), { prefix: '/uploads/' });

  // Browser dashboard (public/index.html) at /
  app.useStaticAssets(join(process.cwd(), 'public'));

  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  const corsOrigin = config.get<string>('CORS_ORIGIN');
  app.enableCors({
    origin: corsOrigin ? corsOrigin.split(',').map((o) => o.trim()) : true,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  const swaggerEnabled = config.get<string>('SWAGGER_ENABLED') === 'true';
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

  await app.init();
  const logger = new Logger('Vercel');
  logger.log('🚗 Car Management API ready (serverless)');
  return app.getHttpAdapter().getInstance();
}

export default async function handler(req: any, res: any) {
  // Vercel rewrite /api/:path* adds ?path=<segment> to the query string
  // ("Named parameters pass through in the query string"). Nest's
  // ValidationPipe (forbidNonWhitelisted) rejects that unknown query prop
  // on /api/cars, so strip it before Nest sees the request.
  if (typeof req.url === 'string') {
    try {
      const u = new URL(req.url, 'http://localhost');
      if (u.searchParams.has('path')) {
        u.searchParams.delete('path');
        req.url = u.pathname + (u.search ? u.search : '');
        if (req.query) delete req.query.path;
      }
    } catch {
      // Leave req.url untouched if it cannot be parsed.
    }
  }
  // Vercel rewrites may hand the function the rewritten path (/api/index);
  // normalise it back to the API path the Nest app expects.
  if (typeof req.url === 'string' && req.url.startsWith('/api/index')) {
    req.url = '/api' + req.url.slice('/api/index'.length);
  }
  if (!cachedServer) {
    cachedServer = await createServer();
  }
  return cachedServer(req, res);
}
