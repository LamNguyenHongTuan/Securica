import 'server-only';
import { enforceRateLimit } from '@/lib/security/ratelimit';

/**
 * Checks per-user Gemini AI feedback quota via Upstash Redis (fail-safe to static DB on limit).
 */
export async function checkRateLimitOrBypass(userId: string): Promise<boolean> {
  try {
    const result = await enforceRateLimit('aiFeedback', userId);
    return result.success;
  } catch {
    return false;
  }
}
