import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { enforceRateLimit, hashRequestIpForRateLimit } from '@/lib/security/ratelimit';
import { attachSessionCookie, createUserSession, hashPassword } from '@/lib/security/session';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { validateSafeUsername } from '@/lib/security/username';
import { jsonError, parseStrictJsonBody } from '@/lib/server/http';
import { prisma } from '@/lib/server/prisma';
import { RegisterRequestSchema } from '@/types/game';

export async function POST(request: Request): Promise<NextResponse> {
  const hashedIp = hashRequestIpForRateLimit(request.headers);
  const rate = await enforceRateLimit('register', hashedIp);
  if (!rate.success) {
    return jsonError(429, 'RATE_LIMITED', 'Too many registration attempts. Please try again later.');
  }

  const parsed = await parseStrictJsonBody(request, RegisterRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { username, password, turnstileToken } = parsed.data;

  const turnstile = await verifyTurnstileToken(turnstileToken);
  if (!turnstile.success) {
    return jsonError(403, 'TURNSTILE_FAILED', 'Human verification failed. Please retry.');
  }

  const usernameCheck = validateSafeUsername(username);
  if (!usernameCheck.valid) {
    return jsonError(400, 'INVALID_USERNAME', 'Choose a safe 3-20 character handle without personal info.');
  }

  const trimmedUsername = username.normalize('NFKC').trim();

  const existingUser = await prisma.user.findFirst({
    where: {
      username: { equals: trimmedUsername, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (existingUser) {
    return jsonError(409, 'USERNAME_TAKEN', 'That scout handle is already taken.');
  }

  const passwordHash = await hashPassword(password);

  try {
    const user = await prisma.user.create({
      data: {
        username: trimmedUsername,
        passwordHash,
      },
      select: {
        id: true,
        username: true,
      },
    });

    const { rawToken, expiresAt } = await createUserSession(user.id);
    const response = NextResponse.json(
      {
        userId: user.id,
        username: user.username,
        badges: [],
      },
      { status: 201 }
    );
    attachSessionCookie(response, rawToken, expiresAt);
    return response;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return jsonError(409, 'USERNAME_TAKEN', 'That scout handle is already taken.');
    }
    return jsonError(500, 'REGISTRATION_FAILED', 'Could not create account.');
  }
}
