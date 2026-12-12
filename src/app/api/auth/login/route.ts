import { NextResponse } from 'next/server';
import { enforceRateLimit, hashRequestIpForRateLimit } from '@/lib/security/ratelimit';
import { attachSessionCookie, createUserSession, verifyPassword } from '@/lib/security/session';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import {
  clearFailedLoginAttempts,
  isLoginAttemptBlocked,
  recordFailedLoginAttempt,
} from '@/lib/server/login-ratelimit';
import { prisma } from '@/lib/server/prisma';
import { LoginRequestSchema } from '@/types/game';

// Precomputed valid bcrypt cost-12 hash so missing users still undergo constant-time verification.
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.1H0z1H0z1H0z1H0z1H0z1H0z1H0z1H.';

export async function POST(request: Request): Promise<NextResponse> {
  const hashedIp = hashRequestIpForRateLimit(request.headers);
  const outerRate = await enforceRateLimit('login', hashedIp);
  if (!outerRate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many login requests. Please wait a moment.');
  }

  const parsed = await parseStrictJsonBody(request, LoginRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { username, password } = parsed.data;
  const trimmedUsername = username.normalize('NFKC').trim();

  const blocked = await isLoginAttemptBlocked(hashedIp, trimmedUsername);
  if (blocked) {
    return jsonError(429, 'LOGIN_LOCKED', 'Too many failed login attempts. Try again in 15 minutes.');
  }

  const user = await prisma.user.findFirst({
    where: {
      username: { equals: trimmedUsername, mode: 'insensitive' },
    },
    select: {
      id: true,
      username: true,
      passwordHash: true,
      badges: {
        select: { badgeId: true },
      },
    },
  });

  const passwordValid = await verifyPassword(password, user?.passwordHash ?? DUMMY_BCRYPT_HASH);
  if (!user || !passwordValid) {
    await recordFailedLoginAttempt(hashedIp, trimmedUsername);
    return jsonError(401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
  }

  await clearFailedLoginAttempts(hashedIp, trimmedUsername);
  const { rawToken, expiresAt } = await createUserSession(user.id);

  const response = NextResponse.json(
    {
      userId: user.id,
      username: user.username,
      badges: user.badges.map((b) => b.badgeId),
    },
    { status: 200 }
  );
  attachSessionCookie(response, rawToken, expiresAt);
  return response;
}
