import * as Joi from 'joi';

/**
 * Environment validation — the app refuses to start with a bad config.
 * Applied by ConfigModule in app.module.ts.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().default(3000),

  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().default(5432),
  DB_USERNAME: Joi.string().default('postgres'),
  DB_PASSWORD: Joi.string().default('postgres'),
  DB_NAME: Joi.string().default('car_management'),
  // Vercel Neon integration provides a connection URL instead of DB_*.
  DATABASE_URL: Joi.string().optional(),
  POSTGRES_URL: Joi.string().optional(),
  DB_SYNCHRONIZE: Joi.string().valid('true', 'false').default('false'),
  DB_SEED: Joi.string().valid('true', 'false').optional(),

  // In production the secret must be set, long, and not the dev default.
  JWT_SECRET: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(32).invalid('dev-only-secret-change-me-in-production').required(),
    otherwise: Joi.string().min(16).default('dev-only-secret-change-me-in-production'),
  }),
  JWT_EXPIRES_IN: Joi.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_DAYS: Joi.number().min(1).max(90).default(7),

  CORS_ORIGIN: Joi.string().allow('').optional(),
  SWAGGER_ENABLED: Joi.string().valid('true', 'false', '').optional(),
  UPLOAD_DIR: Joi.string().default('uploads'),
  THROTTLE_LIMIT: Joi.number().min(1).default(100),
});
