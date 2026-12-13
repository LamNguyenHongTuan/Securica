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
  | 'aiFeedback'
  | 'matchStart'
  | 'matchSubmit'
  | 'realtimeAuth';

interface BucketSpec {
  requests: number;
  windowMs: number;
  windowLabel: `${number} s` | `${number} m`;
  prefix: string;
}

const BUCKET_SPECS: Record<RateLimitBucket, BucketSpec> = {
  register: { requests: 50, windowMs: 10 * 60 * 1000, windowLabel: '10 m', prefix: 'cs:rl:register' },
  login: { requests: 10, windowMs: 5 * 60 * 1000, windowLabel: '5 m', prefix: 'cs:rl:login' },
  createRoom: { requests: 15, windowMs: 10 * 60 * 1000, windowLabel: '10 m', prefix: 'cs:rl:create_room' },
  joinRoom: { requests: 15, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:join_room' },
  quickEmote: { requests: 1, windowMs: 2 * 1000, windowLabel: '2 s', prefix: 'cs:rl:emote' },
  aiFeedback: { requests: 12, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:ai_feedback' },
  matchStart: { requests: 10, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:match_start' },
  matchSubmit: { requests: 30, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:match_submit' },
  realtimeAuth: { requests: 30, windowMs: 60 * 1000, windowLabel: '1 m', prefix: 'cs:rl:realtime_auth' },
};

let cachedLimiters: Record<RateLimitBucket, Ratelimit> | null = null;
const memoryFallbackStore = new Map<string, number[]>();

function getUpstashLimiters(): Record<RateLimitBucket, Ratelimit> | null {
  if (cachedLimiters) {
    return cachedLimiters;
  }

  const env = getServerEnv();
  const isTestMode = env.CYBERSCOUT_TEST_MODE === '1' || env.NODE_ENV !== 'production';

  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    if (!isTestMode) {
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
    matchStart: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.matchStart.requests, BUCKET_SPECS.matchStart.windowLabel),
      prefix: BUCKET_SPECS.matchStart.prefix,
    }),
    matchSubmit: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.matchSubmit.requests, BUCKET_SPECS.matchSubmit.windowLabel),
      prefix: BUCKET_SPECS.matchSubmit.prefix,
    }),
    realtimeAuth: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(BUCKET_SPECS.realtimeAuth.requests, BUCKET_SPECS.realtimeAuth.windowLabel),
      prefix: BUCKET_SPECS.realtimeAuth.prefix,
    }),
  };

  return cachedLimiters;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (
    lower === '::1' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80:') ||
    lower.startsWith('::ffff:127.') ||
    lower.startsWith('::ffff:10.') ||
    lower.startsWith('::ffff:192.168.')
  ) {
    return true;
  }

  const parts = lower.split('.');
  if (parts.length !== 4) {
    return false;
  }
  const a = Number(parts[0]);
  const b = Number(parts[1]);
  if (Number.isNaN(a) || Number.isNaN(b)) {
    return true;
  }

  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function extractClientIp(headers: Headers): string {
  if (process.env.CYBERSCOUT_TEST_MODE === '1') {
    const testForwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (testForwarded) {
      return testForwarded;
    }
  }

  if (process.env.TRUST_CLOUDFLARE_PROXY === '1') {
    const cfIp = headers.get('cf-connecting-ip')?.trim();
    if (cfIp) {
      return cfIp;
    }
  }

  const vercelIp = headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelIp) {
    return vercelIp;
  }

  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }

  const xffHeader = headers.get('x-forwarded-for');
  if (xffHeader) {
    const entries = xffHeader
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const candidate = entries[i];
      if (candidate && !isPrivateOrLoopbackIp(candidate)) {
        return candidate;
      }
    }
  }

  return 'unknown';
}

/**
 * Zero-PII transient IP hashing: produces a salted HMAC-SHA256 key for short-lived Redis
 * rate-limit buckets without ever logging or persisting raw IP addresses.
 */
export function hashRequestIpForRateLimit(headers: Headers): string {
  const rawIp = extractClientIp(headers);
  const env = getServerEnv();
  const isProductionStrict = env.NODE_ENV === 'production' && env.CYBERSCOUT_TEST_MODE !== '1';
  const salt = isProductionStrict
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
