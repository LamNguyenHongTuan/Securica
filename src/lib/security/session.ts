import 'server-only';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { requireServerSecret } from '@/lib/env';
import { prisma } from '@/lib/server/prisma';

const BCRYPT_COST = 12;
const SESSION_COOKIE_NAME = 'cyberscout_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const REALTIME_JWT_TTL = '15m';

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  username: string;
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, BCRYPT_COST);
}

export async function verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Persists a new opaque SHA-256 hashed session in PostgreSQL and returns the raw cookie token.
 */
export async function createUserSession(userId: string): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateOpaqueSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

export function attachSessionCookie(response: NextResponse, rawToken: string, expiresAt: Date): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
}

/**
 * Reads the HttpOnly session cookie from the current request and verifies it against PostgreSQL.
 */
export async function getAuthenticatedSession(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          username: true,
        },
      },
    },
  });

  if (!session || session.expiresAt.getTime() <= Date.now()) {
    return null;
  }

  return {
    sessionId: session.id,
    userId: session.user.id,
    username: session.user.username,
  };
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  await prisma.session.deleteMany({
    where: { tokenHash },
  });
}

/**
 * Mints a short-lived Supabase Realtime JWT (`role: 'authenticated'`, `sub: userId`)
 * evaluated by `public.is_room_member(realtime.topic(), auth.jwt() ->> 'sub')`.
 */
export async function mintRealtimeJwt(
  userId: string,
  roomCode: string
): Promise<{ token: string; expiresAt: string }> {
  const jwtSecret = requireServerSecret('SUPABASE_JWT_SECRET');
  const encodedSecret = new TextEncoder().encode(jwtSecret);
  const expiresAtDate = new Date(Date.now() + 15 * 60 * 1000);

  const token = await new SignJWT({
    role: 'authenticated',
    aud: 'authenticated',
    room_code: roomCode,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(REALTIME_JWT_TTL)
    .sign(encodedSecret);

  return {
    token,
    expiresAt: expiresAtDate.toISOString(),
  };
}
