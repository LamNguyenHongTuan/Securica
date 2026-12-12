import 'server-only';
import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';

export function jsonError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: code, message }, { status });
}

export async function parseStrictJsonBody<T>(
  request: Request,
  schema: ZodType<T>
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_JSON', 'Request body must be valid JSON.'),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError(400, 'VALIDATION_ERROR', 'Request payload failed validation.'),
    };
  }

  return { ok: true, data: parsed.data };
}
