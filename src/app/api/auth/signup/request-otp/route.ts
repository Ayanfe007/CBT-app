import { NextResponse } from 'next/server';
import { sendOtpEmail } from '@/lib/email/mailer';
import { issueOtpChallenge } from '@/lib/auth/otp-db';
import { clearSignupVerificationCookie } from '@/lib/auth/signup-verification';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { signupRequestSchema } from '@/lib/validators';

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

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = signupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check the username, name, and email.' }, { status: 400 });
  }

  const { email, username, fullName } = parsed.data;
  try {
    // A fresh signup request invalidates any prior verified-email state.
    await clearSignupVerificationCookie();

    const ipLimit = await consumeDatabaseRateLimit({
      identity: `signup-otp:ip:${requestIp(req)}`,
      maxRequests: 20,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const emailLimit = await consumeDatabaseRateLimit({
      identity: `signup-otp:email:${email}`,
      maxRequests: 5,
      windowSeconds: 60 * 60,
    });
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.resetAt);

    const [usernameLookup, emailLookup] = await Promise.all([
      getSupabaseAdmin().from('profiles').select('id').eq('username', username).maybeSingle(),
      getSupabaseAdmin().from('profiles').select('id').eq('email', email).maybeSingle(),
    ]);
    if (usernameLookup.error || emailLookup.error) {
      return NextResponse.json({ error: 'Signup is temporarily unavailable.' }, { status: 503 });
    }

    // Keep the response generic so this endpoint doesn't disclose registered accounts.
    if (usernameLookup.data || emailLookup.data) {
      return NextResponse.json({
        ok: true,
        message: 'If the details are eligible, a verification code will be sent.',
      });
    }

    const challenge = await issueOtpChallenge({ email, purpose: 'signup', ttlSeconds: 600 });
    try {
      await sendOtpEmail({
        to: email,
        code: challenge.code,
        purpose: 'signup',
        expiresInMinutes: 10,
      });
    } catch {
      // A repeated request invalidates this pending challenge before issuing another.
      return NextResponse.json({ error: 'Email delivery is temporarily unavailable.' }, { status: 503 });
    }

    return NextResponse.json({
      ok: true,
      message: 'If the details are eligible, a verification code will be sent.',
    });
  } catch {
    return NextResponse.json({ error: 'Signup is temporarily unavailable.' }, { status: 503 });
  }
}
