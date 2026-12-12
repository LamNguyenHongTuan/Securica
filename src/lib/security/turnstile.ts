import 'server-only';
import { z } from 'zod';
import { getServerEnv, requireServerSecret } from '@/lib/env';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';

const TurnstileVerifyResponseSchema = z.object({
  success: z.boolean(),
  'error-codes': z.array(z.string()).optional(),
});

export interface TurnstileResult {
  success: boolean;
  errorCodes: string[];
}

/**
 * Verifies a Cloudflare Turnstile token strictly on the server.
 * Zero-PII: never forwards client IP addresses to Turnstile.
 */
export async function verifyTurnstileToken(token: string): Promise<TurnstileResult> {
  if (!token || token.trim().length === 0) {
    return { success: false, errorCodes: ['missing-input-response'] };
  }

  const env = getServerEnv();

  // Deterministic local/CI test fixture handling when test mode is explicitly enabled
  const isTestMode = env.NODE_ENV === 'test' || env.CYBERSCOUT_TEST_MODE === '1';
  if (isTestMode && env.TURNSTILE_SECRET_KEY === TURNSTILE_TEST_SECRET) {
    if (token === 'test-turnstile-pass') {
      return { success: true, errorCodes: [] };
    }
    if (token === 'test-turnstile-fail') {
      return { success: false, errorCodes: ['invalid-input-response'] };
    }
  }

  const secret = requireServerSecret('TURNSTILE_SECRET_KEY');

  try {
    const body = new URLSearchParams({
      secret,
      response: token,
    });

    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });

    if (!response.ok) {
      return { success: false, errorCodes: [`http-${response.status}`] };
    }

    const json: unknown = await response.json();
    const parsed = TurnstileVerifyResponseSchema.safeParse(json);
    if (!parsed.success) {
      return { success: false, errorCodes: ['invalid-verify-response'] };
    }

    return {
      success: parsed.data.success,
      errorCodes: parsed.data['error-codes'] ?? [],
    };
  } catch {
    return { success: false, errorCodes: ['siteverify-network-error'] };
  }
}
