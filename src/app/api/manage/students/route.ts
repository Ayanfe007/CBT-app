import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }

  const { data, error } = await getSupabaseAdmin()
    .from('profiles')
    .select('id, username, full_name, email, email_verified_at, is_active, created_at')
    .eq('role', 'student')
    .order('full_name');

  if (error) {
    return NextResponse.json({ error: 'Could not load student profiles.' }, { status: 503 });
  }

  const students = (data ?? []).map((profile) => ({
    id: profile.id,
    full_name: profile.full_name,
    login_id: profile.username,
    email: profile.email,
    email_verified_at: profile.email_verified_at,
    is_active: profile.is_active,
    created_at: profile.created_at,
  }));

  return NextResponse.json(
    { students },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/** Account creation is intentionally reserved for student OTP signup. */
export async function POST() {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  return NextResponse.json(
    { error: 'Students create accounts through the email-OTP signup flow.' },
    { status: 410 }
  );
}
