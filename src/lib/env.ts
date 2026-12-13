import 'server-only';
import { z } from 'zod';

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CYBERSCOUT_TEST_MODE: z.string().optional(),
  TRUST_CLOUDFLARE_PROXY: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  SESSION_SECRET: z.string().min(32).optional(),
  RATE_LIMIT_SALT: z.string().min(16).optional(),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Parses and caches validated server-only environment variables on demand
 * so build-time static analysis does not fail when runtime secrets are injected later.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = ServerEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    CYBERSCOUT_TEST_MODE: process.env.CYBERSCOUT_TEST_MODE,
    TRUST_CLOUDFLARE_PROXY: process.env.TRUST_CLOUDFLARE_PROXY,
    DATABASE_URL: process.env.DATABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_JWT_SECRET: process.env.SUPABASE_JWT_SECRET,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    SESSION_SECRET: process.env.SESSION_SECRET,
    RATE_LIMIT_SALT: process.env.RATE_LIMIT_SALT,
  });

  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid server environment configuration: ${missing}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

/**
 * Helper to fetch a required secret at runtime with explicit fail-closed semantics.
 */
export function requireServerSecret<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = getServerEnv()[key];
  if (value === undefined || value === '') {
    throw new Error(`Missing required server environment secret: ${String(key)}`);
  }
  return value as NonNullable<ServerEnv[K]>;
}
