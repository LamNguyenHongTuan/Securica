import 'server-only';
import crypto from 'node:crypto';
import { Redis } from '@upstash/redis';
import { getServerEnv } from '@/lib/env';

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60;
const KEY_PREFIX = 'cs:rl:login_fail:';

let cachedRedis: Redis | null | undefined;
const memoryFailures = new Map<string, { count: number; expiresAt: number }>();

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) {
    return cachedRedis;
  }
  const env = getServerEnv();
  const isTestMode = env.CYBERSCOUT_TEST_MODE === '1' || env.NODE_ENV !== 'production';
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    if (!isTestMode) {
      throw new Error('Upstash Redis credentials are required in production');
    }
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
  return cachedRedis;
}

function buildLoginAttemptKey(hashedIp: string, username: string): string {
  const userHash = crypto.createHash('sha256').update(username.toLowerCase()).digest('hex');
  return `${KEY_PREFIX}${hashedIp}:${userHash}`;
}

export async function isLoginAttemptBlocked(hashedIp: string, username: string): Promise<boolean> {
  const key = buildLoginAttemptKey(hashedIp, username);
  const redis = getRedisClient();

  if (!redis) {
    const entry = memoryFailures.get(key);
    if (!entry || entry.expiresAt <= Date.now()) {
      memoryFailures.delete(key);
      return false;
    }
    return entry.count >= MAX_FAILED_ATTEMPTS;
  }

  const count = await redis.get<number>(key);
  return (count ?? 0) >= MAX_FAILED_ATTEMPTS;
}

export async function recordFailedLoginAttempt(hashedIp: string, username: string): Promise<void> {
  const key = buildLoginAttemptKey(hashedIp, username);
  const redis = getRedisClient();

  if (!redis) {
    const now = Date.now();
    const existing = memoryFailures.get(key);
    if (!existing || existing.expiresAt <= now) {
      memoryFailures.set(key, { count: 1, expiresAt: now + WINDOW_SECONDS * 1000 });
    } else {
      existing.count += 1;
    }
    return;
  }

  const nextCount = await redis.incr(key);
  if (nextCount === 1) {
    await redis.expire(key, WINDOW_SECONDS);
  }
}

export async function clearFailedLoginAttempts(hashedIp: string, username: string): Promise<void> {
  const key = buildLoginAttemptKey(hashedIp, username);
  const redis = getRedisClient();

  if (!redis) {
    memoryFailures.delete(key);
    return;
  }

  await redis.del(key);
}
