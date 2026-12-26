import { hash } from 'bcryptjs';
import { NextResponse } from 'next/server';
import { createProfileSession } from '@/lib/auth/sessions';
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
      identity: `legacy-completion-verify:ip:${requestIp(req)}`,
      maxRequests: 30,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const emailLimit = await consumeDatabaseRateLimit({
      identity: `legacy-completion-verify:email:${email}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    });
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.resetAt);

    const challenge = await consumeOtpChallenge({ email, purpose: 'legacy_completion', code });
    if (!challenge.valid || !challenge.profileId) {
      return NextResponse.json({ error: 'Invalid or expired verification code.' }, { status: 400 });
    }

    const passwordHash = await hash(password, 12);
    const { data, error } = await getSupabaseAdmin().rpc('complete_legacy_student_profile', {
      p_profile_id: challenge.profileId,
      p_email: email,
      p_password_hash: passwordHash,
    });
    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'That email is already in use.' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Account completion is temporarily unavailable.' }, { status: 503 });
    }

    const profile = Array.isArray(data) ? data[0] : null;
    if (!profile?.profile_id || !Number.isInteger(profile.session_version)) {
      return NextResponse.json({ error: 'Account completion could not be confirmed.' }, { status: 503 });
    }

    await createProfileSession({
      profileId: String(profile.profile_id),
      role: 'student',
      sessionVersion: Number(profile.session_version),
    });
    return NextResponse.json({ ok: true, studentId: String(profile.profile_id) });
  } catch {
    return NextResponse.json({ error: 'Account completion is temporarily unavailable.' }, { status: 503 });
  }
}
