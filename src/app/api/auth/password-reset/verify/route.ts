import { hash } from 'bcryptjs';
import { NextResponse } from 'next/server';
import { consumeOtpChallenge } from '@/lib/auth/otp-db';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { otpPasswordResetSchema } from '@/lib/validators';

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
    { error: 'Too many attempts. Please wait before trying again.' },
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

  const parsed = otpPasswordResetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check the email, code, and new password.' }, { status: 400 });
  }

  const { email, code, password } = parsed.data;
  try {
    const ipLimit = await consumeDatabaseRateLimit({
      identity: `password-reset-verify:ip:${requestIp(req)}`,
      maxRequests: 30,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const emailLimit = await consumeDatabaseRateLimit({
      identity: `password-reset-verify:email:${email}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    });
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.resetAt);

    const challenge = await consumeOtpChallenge({ email, purpose: 'password_reset', code });
    if (!challenge.valid || !challenge.profileId) {
      return NextResponse.json({ error: 'Invalid or expired verification code.' }, { status: 400 });
    }

    const passwordHash = await hash(password, 12);
    const { data, error } = await getSupabaseAdmin().rpc('reset_profile_password', {
      p_profile_id: challenge.profileId,
      p_password_hash: passwordHash,
    });
    if (error) {
      return NextResponse.json({ error: 'Password reset is temporarily unavailable.' }, { status: 503 });
    }
    const profile = Array.isArray(data) ? data[0] : null;
    if (!profile?.profile_id || !Number.isInteger(profile.session_version)) {
      return NextResponse.json({ error: 'Password reset could not be confirmed.' }, { status: 503 });
    }

    // The database RPC increments session_version, invalidating every existing cookie.
    return NextResponse.json({ ok: true, message: 'Password reset. Please sign in again.' });
  } catch {
    return NextResponse.json({ error: 'Password reset is temporarily unavailable.' }, { status: 503 });
  }
}
