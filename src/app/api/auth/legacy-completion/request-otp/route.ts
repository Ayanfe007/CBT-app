import { compare } from 'bcryptjs';
import { NextResponse } from 'next/server';
import { issueOtpChallenge } from '@/lib/auth/otp-db';
import { sendOtpEmail } from '@/lib/email/mailer';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { legacyCompletionRequestSchema } from '@/lib/validators';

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
    { error: 'Too many requests. Please wait before trying again.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  );
}

const genericMessage = 'If the account details are eligible, a verification code will be sent.';

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = legacyCompletionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check the username, PIN, and email.' }, { status: 400 });
  }

  const { username, pin, email } = parsed.data;
  try {
    const ipLimit = await consumeDatabaseRateLimit({
      identity: `legacy-completion:ip:${requestIp(req)}`,
      maxRequests: 15,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const accountLimit = await consumeDatabaseRateLimit({
      identity: `legacy-completion:username:${username}`,
      maxRequests: 6,
      windowSeconds: 15 * 60,
    });
    if (!accountLimit.allowed) return rateLimitResponse(accountLimit.resetAt);

    const { data: profile, error } = await getSupabaseAdmin()
      .from('profiles')
      .select('id, legacy_pin_hash, password_hash, is_active, role')
      .eq('username', username)
      .maybeSingle();
    if (error) return NextResponse.json({ error: 'Account completion is temporarily unavailable.' }, { status: 503 });

    if (
      !profile ||
      profile.role !== 'student' ||
      profile.is_active !== true ||
      profile.password_hash ||
      !profile.legacy_pin_hash
    ) {
      return NextResponse.json({ ok: true, message: genericMessage });
    }

    const validPin = await compare(pin, profile.legacy_pin_hash);
    if (!validPin) return NextResponse.json({ ok: true, message: genericMessage });

    const { data: emailOwner, error: emailError } = await getSupabaseAdmin()
      .from('profiles')
      .select('id')
      .eq('email', email)
      .maybeSingle();
    if (emailError) {
      return NextResponse.json({ error: 'Account completion is temporarily unavailable.' }, { status: 503 });
    }
    if (emailOwner && emailOwner.id !== profile.id) {
      return NextResponse.json({ ok: true, message: genericMessage });
    }

    const challenge = await issueOtpChallenge({
      email,
      purpose: 'legacy_completion',
      profileId: profile.id,
      ttlSeconds: 600,
    });
    try {
      await sendOtpEmail({
        to: email,
        code: challenge.code,
        purpose: 'legacy_completion',
        expiresInMinutes: 10,
      });
    } catch {
      return NextResponse.json({ error: 'Email delivery is temporarily unavailable.' }, { status: 503 });
    }

    return NextResponse.json({ ok: true, message: genericMessage });
  } catch {
    return NextResponse.json({ error: 'Account completion is temporarily unavailable.' }, { status: 503 });
  }
}
