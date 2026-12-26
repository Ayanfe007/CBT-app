import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getAcademicLevelFromCourseCode } from '@/lib/assessment-rules';

const courseSchema = z.object({
  course_code: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  duration_minutes: z.coerce.number().int().positive().optional(),
  questions_per_test: z.coerce.number().int().nonnegative().optional().nullable(),
  pass_mark_percent: z.coerce.number().int().min(0).max(100).optional(),
  max_attempts: z.coerce.number().int().positive().optional(),
  is_active: z.boolean().optional(),
  show_result_to_student: z.boolean().optional(),
  show_review_to_student: z.boolean().optional(),
  max_pause_minutes: z.coerce.number().int().nonnegative().optional(),
});

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;
  const { data, error } = await getSupabaseAdmin()
    .from('courses')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
  }
  return NextResponse.json({ course: data });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;
  const parsed = courseSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  }
  if (parsed.data.course_code && getAcademicLevelFromCourseCode(parsed.data.course_code) == null) {
    return NextResponse.json({ error: 'Course code must contain one three- or four-digit course number, for example CHM 101.' }, { status: 400 });
  }
  const { data, error } = await getSupabaseAdmin()
    .from('courses')
    .update(parsed.data)
    .eq('id', id)
    .select()
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
  }

  const defaultSettings: Record<string, number | boolean | null> = {};
  if (parsed.data.duration_minutes != null) {
    defaultSettings.exam_mode_duration_minutes = parsed.data.duration_minutes;
    defaultSettings.test_mode_duration_minutes = parsed.data.duration_minutes;
    defaultSettings.max_duration_minutes = parsed.data.duration_minutes;
    defaultSettings.allow_custom_time = parsed.data.duration_minutes > 5;
  }
  if (Object.prototype.hasOwnProperty.call(parsed.data, 'questions_per_test')) {
    const cap = parsed.data.questions_per_test;
    defaultSettings.maximum_questions = cap != null && cap > 0 ? cap : null;
  }
  if (Object.keys(defaultSettings).length) {
    const { error: settingsError } = await getSupabaseAdmin()
      .from('assessment_options')
      .update({ ...defaultSettings, updated_at: new Date().toISOString() })
      .eq('course_id', id)
      .eq('is_legacy_default', true);
    if (settingsError) {
      console.error('[/api/manage/courses/:id] default assessment settings sync failed:', settingsError.message);
    }
  }
  return NextResponse.json({ course: data });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;
  const { error } = await getSupabaseAdmin().from('courses').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
