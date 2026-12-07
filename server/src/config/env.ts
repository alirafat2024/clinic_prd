import path from 'node:path';
import { config as loadEnvFile } from 'dotenv';
import { z } from 'zod';

/**
 * Load environment variables.
 *
 * Resolution order (first value wins, existing process env is never overwritten):
 *   1. Real process environment (e.g. Replit secrets / production platform)
 *   2. Repository root `.env`  (../.env relative to the server package)
 *   3. Package local `.env`
 */
function loadDotEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), '../.env'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const candidate of candidates) {
    loadEnvFile({ path: candidate, override: false });
  }
}

loadDotEnv();

const booleanish = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_BASE_URL: z.string().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(7),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(1).default(30),
  PASSWORD_HASH_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  MAX_LOGIN_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).default(300),
  ENABLE_HTTPS_REDIRECT: booleanish.default('false'),

  UPLOAD_DIR: z.string().default('storage/uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(100).default(10),

  CLINIC_TIMEZONE: z.string().default('Asia/Kabul'),

  BACKUP_DIR: z.string().default('backups'),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  BACKUP_ENCRYPTION_KEY: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const raw = parsed.data;

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isDevelopment: raw.NODE_ENV === 'development',
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: raw.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  accessTokenTtlSeconds: raw.ACCESS_TOKEN_TTL_MINUTES * 60,
  refreshTokenTtlSeconds: raw.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
  sessionIdleTimeoutMs: raw.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000,
  maxUploadBytes: raw.MAX_UPLOAD_MB * 1024 * 1024,
  /** Absolute path used for uploaded files. */
  uploadDirAbsolute: path.resolve(process.cwd(), raw.UPLOAD_DIR),
  backupDirAbsolute: path.resolve(process.cwd(), raw.BACKUP_DIR),
} as const;

export type Env = typeof env;
