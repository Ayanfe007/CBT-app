import { compare } from 'bcryptjs';
import { NextResponse } from 'next/server';
import { createProfileSession } from '@/lib/auth/sessions';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { studentProfileLoginSchema } from '@/lib/validators';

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

  const parsed = studentProfileLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid username or email and password.' }, { status: 400 });
  }

  const { username, password } = parsed.data;
  try {
    const ipLimit = await consumeDatabaseRateLimit({
      identity: `student-login:ip:${requestIp(req)}`,
      maxRequests: 20,
      windowSeconds: 60 * 60,
    });
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.resetAt);

    const usernameLimit = await consumeDatabaseRateLimit({
      identity: `student-login:username:${username}`,
      maxRequests: 10,
      windowSeconds: 15 * 60,
    });
    if (!usernameLimit.allowed) return rateLimitResponse(usernameLimit.resetAt);

    const profileQuery = getSupabaseAdmin()
      .from('profiles')
      .select('id, password_hash, is_active, role, session_version, email_verified_at');
    const { data: profile, error } = username.includes('@')
      ? await profileQuery.eq('email', username).maybeSingle()
      : await profileQuery.eq('username', username).maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Login is temporarily unavailable.' }, { status: 503 });
    }
    if (!profile || profile.role !== 'student' || profile.is_active !== true) {
      return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 });
    }
    if (!profile.password_hash) {
      return NextResponse.json({
        code: 'ACCOUNT_COMPLETION_REQUIRED',
        error: 'Complete your student account before signing in.',
      }, { status: 409 });
    }
    if (!profile.email_verified_at) {
      return NextResponse.json({ error: 'Verify your email before signing in.' }, { status: 403 });
    }

    const validPassword = await compare(password, profile.password_hash);
    if (!validPassword) {
      return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 });
    }

    await createProfileSession({
      profileId: profile.id,
      role: 'student',
      sessionVersion: profile.session_version,
    });

    return NextResponse.json({ ok: true, studentId: profile.id });
  } catch {
    return NextResponse.json({ error: 'Login is temporarily unavailable.' }, { status: 503 });
  }
}
