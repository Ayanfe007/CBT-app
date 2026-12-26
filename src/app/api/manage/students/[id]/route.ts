import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const profileIdSchema = z.string().uuid();
const updateSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  is_active: z.boolean(),
});

export const runtime = 'nodejs';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }

  const { id: rawId } = await params;
  const id = profileIdSchema.safeParse(rawId);
  if (!id.success) {
    return NextResponse.json({ error: 'Invalid student profile ID.' }, { status: 400 });
  }
  const profileId = id.data.toLowerCase();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid student profile update.' }, { status: 400 });
  }

  const { data, error } = await getSupabaseAdmin().rpc('admin_update_student_profile', {
    p_profile_id: profileId,
    p_full_name: parsed.data.full_name,
    p_is_active: parsed.data.is_active,
  });

  if (error) {
    if (error.code === 'P0001') {
      return NextResponse.json({ error: 'Student profile not found or incomplete.' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Could not update student profile.' }, { status: 503 });
  }

  const profile = Array.isArray(data) ? data[0] : null;
  if (!profile) {
    return NextResponse.json({ error: 'Student profile update could not be confirmed.' }, { status: 503 });
  }

  return NextResponse.json({
    student: {
      id: profile.profile_id,
      full_name: profile.full_name,
      login_id: profile.username,
      is_active: profile.is_active,
    },
  });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }

  const { id: rawId } = await params;
  const id = profileIdSchema.safeParse(rawId);
  if (!id.success) {
    return NextResponse.json({ error: 'Invalid student profile ID.' }, { status: 400 });
  }
  const profileId = id.data.toLowerCase();

  const { data, error } = await getSupabaseAdmin().rpc('admin_delete_student_profile', {
    p_profile_id: profileId,
  });
  if (error) {
    if (error.code === 'P0001') {
      return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Could not delete student profile.' }, { status: 503 });
  }
  if (typeof data !== 'string' || data.toLowerCase() !== profileId) {
    return NextResponse.json({ error: 'Student deletion could not be confirmed.' }, { status: 503 });
  }

  return NextResponse.json({ ok: true });
}
