import 'server-only';
import crypto from 'node:crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { getServerEnv, requireServerSecret } from '@/lib/env';

export type RateLimitBucket =
  | 'register'
  | 'login'
  | 'createRoom'
  | 'joinRoom'
  | 'quickEmote'
  | 'aiFeedback';

interface BucketSpec {
  requests: number;
  windowMs: number;
  windowLabel: `${number} s` | `${number} m`;
  prefix: string;
}

const BUCKET_SPECS: Record<RateLimitBucket, BucketSpec> = {
  register: { requests: 5, windowMs: 10 * 60 * 1000, windowLabel: '10 m', prefix: 'cs:rl:register' },
  login: { requests: 10, windowMs: 5 * 60 * 1000, windowLabel: '5 m', prefix: 'cs:rl:login' },
  createRoom: { requests: 5, windowMs: 10 * 60 * 1000, windowLabel: '10 m', prefix: 'cs:rl:create_room' },
  joinRoom: { requests: 15, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:join_room' },
  quickEmote: { requests: 1, windowMs: 2 * 1000, windowLabel: '2 s', prefix: 'cs:rl:emote' },
  aiFeedback: { requests: 12, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:ai_feedback' },
};

let cachedLimiters: Record<RateLimitBucket, Ratelimit> | null = null;
const memoryFallbackStore = new Map<string, number[]>();

function getUpstashLimiters(): Record<RateLimitBucket, Ratelimit> | null {
  if (cachedLimiters) {
    return cachedLimiters;
  }

  const env = getServerEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Upstash Redis credentials are required in production');
    }
    return null;
  }

  const redis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });

  cachedLimiters = {
    register: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.register.requests, BUCKET_SPECS.register.windowLabel),
      prefix: BUCKET_SPECS.register.prefix,
    }),
    login: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.login.requests, BUCKET_SPECS.login.windowLabel),
      prefix: BUCKET_SPECS.login.prefix,
    }),
    createRoom: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.createRoom.requests, BUCKET_SPECS.createRoom.windowLabel),
      prefix: BUCKET_SPECS.createRoom.prefix,
    }),
    joinRoom: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.joinRoom.requests, BUCKET_SPECS.joinRoom.windowLabel),
      prefix: BUCKET_SPECS.joinRoom.prefix,
    }),
    quickEmote: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.quickEmote.requests, BUCKET_SPECS.quickEmote.windowLabel),
      prefix: BUCKET_SPECS.quickEmote.prefix,
    }),
    aiFeedback: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.aiFeedback.requests, BUCKET_SPECS.aiFeedback.windowLabel),
      prefix: BUCKET_SPECS.aiFeedback.prefix,
    }),
  };

  return cachedLimiters;
}

/**
 * Zero-PII transient IP hashing: produces a salted HMAC-SHA256 key for short-lived Redis
 * rate-limit buckets without ever logging or persisting raw IP addresses.
 */
export function hashRequestIpForRateLimit(headers: Headers): string {
  const forwardedFor = headers.get('x-forwarded-for');
  const rawIp = forwardedFor?.split(',')[0]?.trim() || headers.get('x-real-ip')?.trim() || 'unknown';
  const env = getServerEnv();
  const salt =
    env.NODE_ENV === 'production'
      ? requireServerSecret('RATE_LIMIT_SALT')
      : (env.RATE_LIMIT_SALT ?? 'cyberscout-dev-rate-limit-salt');

  return crypto.createHmac('sha256', salt).update(rawIp).digest('hex');
}

export interface RateLimitCheckResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

function checkInMemoryFallback(bucket: RateLimitBucket, identifier: string): RateLimitCheckResult {
  const spec = BUCKET_SPECS[bucket];
  const key = `${spec.prefix}:${identifier}`;
  const now = Date.now();
  const windowStart = now - spec.windowMs;
  const existing = (memoryFallbackStore.get(key) ?? []).filter((ts) => ts > windowStart);

  if (existing.length >= spec.requests) {
    const oldest = existing[0] ?? now;
    return {
      success: false,
      limit: spec.requests,
      remaining: 0,
      reset: oldest + spec.windowMs,
    };
  }

  existing.push(now);
  memoryFallbackStore.set(key, existing);

  return {
    success: true,
    limit: spec.requests,
    remaining: Math.max(0, spec.requests - existing.length),
    reset: now + spec.windowMs,
  };
}

export async function enforceRateLimit(
  bucket: RateLimitBucket,
  identifier: string
): Promise<RateLimitCheckResult> {
  const limiters = getUpstashLimiters();
  if (!limiters) {
    return checkInMemoryFallback(bucket, identifier);
  }

  const result = await limiters[bucket].limit(identifier);
  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    reset: result.reset,
  };
}
