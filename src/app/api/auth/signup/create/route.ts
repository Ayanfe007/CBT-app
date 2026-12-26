import { randomInt } from 'node:crypto';
import { hash } from 'bcryptjs';
import { NextResponse } from 'next/server';
import { createProfileSession } from '@/lib/auth/sessions';
import {
  clearSignupVerificationCookie,
  hasSignupVerificationCookie,
} from '@/lib/auth/signup-verification';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { signupCreateSchema } from '@/lib/validators';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function requestIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')?.trim()
    || 'unknown';
}

function rateLimitResponse(resetAt: number) {
  const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return NextResponse.json(
    { error: 'Too many attempts. Please wait and try again.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  );
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = signupCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check the password and confirmation.' }, { status: 400 });
  }

  const { email, username, fullName, password } = parsed.data;
  try {
    const verified = await hasSignupVerificationCookie({ email, username, fullName });
    if (!verified) {
      return NextResponse.json(
        { error: 'Verify your email code before creating your password.' },
        { status: 403 }
      );
    }

    const ipLimit = await consumeDatabaseRateLimit({
      identity: `signup-create:ip:${requestIp(req)}`,
      maxRequests: 20,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const emailLimit = await consumeDatabaseRateLimit({
      identity: `signup-create:email:${email}`,
      maxRequests: 5,
      windowSeconds: 60 * 60,
    });
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.resetAt);

    const passwordHash = await hash(password, 12);
    const shadowPin = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const shadowPinHash = await hash(shadowPin, 10);
    const { data: profileId, error } = await getSupabaseAdmin().rpc('create_student_profile', {
      p_username: username,
      p_full_name: fullName,
      p_email: email,
      p_password_hash: passwordHash,
      p_shadow_pin_hash: shadowPinHash,
    });

    if (error || typeof profileId !== 'string') {
      if (error?.code === '23505') {
        return NextResponse.json({ error: 'That username or email is already in use.' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Account creation is temporarily unavailable.' }, { status: 503 });
    }

    await createProfileSession({
      profileId,
      role: 'student',
      sessionVersion: 0,
    });
    await clearSignupVerificationCookie();

    return NextResponse.json({ ok: true, studentId: profileId });
  } catch {
    return NextResponse.json({ error: 'Account creation is temporarily unavailable.' }, { status: 503 });
  }
}
