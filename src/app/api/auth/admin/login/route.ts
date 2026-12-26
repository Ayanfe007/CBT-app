import { compare } from 'bcryptjs';
import { NextResponse } from 'next/server';
import { createProfileSession } from '@/lib/auth/sessions';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { profileLoginSchema } from '@/lib/validators';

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
    { error: 'Too many attempts. Try again later.' },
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

  const parsed = profileLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid username and password.' }, { status: 400 });
  }
  const { username, password } = parsed.data;

  try {
    const ipLimit = await consumeDatabaseRateLimit({
      identity: `admin-login:ip:${requestIp(req)}`,
      maxRequests: 10,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const usernameLimit = await consumeDatabaseRateLimit({
      identity: `admin-login:username:${username}`,
      maxRequests: 8,
      windowSeconds: 15 * 60,
    });
    if (!usernameLimit.allowed) return rateLimitResponse(usernameLimit.resetAt);

    const { data: profile, error } = await getSupabaseAdmin()
      .from('profiles')
      .select('id, password_hash, is_active, role, session_version, email_verified_at')
      .eq('username', username)
      .maybeSingle();
    if (error) return NextResponse.json({ error: 'Admin sign-in is temporarily unavailable.' }, { status: 503 });

    if (
      !profile ||
      profile.role !== 'admin' ||
      profile.is_active !== true ||
      !profile.email_verified_at ||
      !profile.password_hash
    ) {
      return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 });
    }
    if (!(await compare(password, profile.password_hash))) {
      return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 });
    }

    await createProfileSession({
      profileId: profile.id,
      role: 'admin',
      sessionVersion: profile.session_version,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Admin sign-in is temporarily unavailable.' }, { status: 503 });
  }
}
