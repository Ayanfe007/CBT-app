import { NextResponse } from 'next/server';
import { issueOtpChallenge } from '@/lib/auth/otp-db';
import { sendOtpEmail } from '@/lib/email/mailer';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { emailSchema } from '@/lib/validators';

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

const genericMessage = 'If an active account uses this email, a reset code will be sent.';

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = emailSchema.safeParse((body as { email?: unknown } | null)?.email);
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  const email = parsed.data;

  try {
    const ipLimit = await consumeDatabaseRateLimit({
      identity: `password-reset:ip:${requestIp(req)}`,
      maxRequests: 20,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const emailLimit = await consumeDatabaseRateLimit({
      identity: `password-reset:email:${email}`,
      maxRequests: 5,
      windowSeconds: 60 * 60,
    });
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.resetAt);

    const { data: profile, error } = await getSupabaseAdmin()
      .from('profiles')
      .select('id, email_verified_at, is_active, password_hash')
      .eq('email', email)
      .maybeSingle();
    if (error) return NextResponse.json({ error: 'Password reset is temporarily unavailable.' }, { status: 503 });

    if (
      profile &&
      profile.is_active === true &&
      profile.email_verified_at &&
      profile.password_hash
    ) {
      const challenge = await issueOtpChallenge({
        email,
        purpose: 'password_reset',
        profileId: profile.id,
        ttlSeconds: 600,
      });
      try {
        await sendOtpEmail({
          to: email,
          code: challenge.code,
          purpose: 'password_reset',
          expiresInMinutes: 10,
        });
      } catch {
        return NextResponse.json({ error: 'Email delivery is temporarily unavailable.' }, { status: 503 });
      }
    }

    return NextResponse.json({ ok: true, message: genericMessage });
  } catch {
    return NextResponse.json({ error: 'Password reset is temporarily unavailable.' }, { status: 503 });
  }
}
