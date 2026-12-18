import { NextResponse } from 'next/server';
import { consumeOtpChallenge } from '@/lib/auth/otp-db';
import { issueSignupVerificationCookie } from '@/lib/auth/signup-verification';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { signupCodeVerifySchema } from '@/lib/validators';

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

  const parsed = signupCodeVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check your details and enter the six-digit code.' }, { status: 400 });
  }

  const { email, username, fullName, code } = parsed.data;
  try {
    const ipLimit = await consumeDatabaseRateLimit({
      identity: `signup-verify:ip:${requestIp(req)}`,
      maxRequests: 30,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const emailLimit = await consumeDatabaseRateLimit({
      identity: `signup-verify:email:${email}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    });
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.resetAt);

    const challenge = await consumeOtpChallenge({ email, purpose: 'signup', code });
    if (!challenge.valid || challenge.profileId !== null) {
      return NextResponse.json({ error: 'Invalid or expired verification code.' }, { status: 400 });
    }

    await issueSignupVerificationCookie({ email, username, fullName });
    return NextResponse.json({
      ok: true,
      message: 'Email verified. Now create your password.',
    });
  } catch {
    return NextResponse.json({ error: 'Code verification is temporarily unavailable.' }, { status: 503 });
  }
}
