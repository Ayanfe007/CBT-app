import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { assessmentOptionSchema } from '@/lib/assessment-option-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Context) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const { data: existing, error: fetchError } = await getSupabaseAdmin()
    .from('assessment_options')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Assessment option not found.' }, { status: 404 });
  }

  const parsed = assessmentOptionSchema.safeParse({ ...existing, ...(body as Record<string, unknown>) });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid assessment settings.', details: parsed.error.issues }, { status: 400 });
  }

  const { data: course, error: courseError } = await getSupabaseAdmin()
    .from('courses')
    .select('id, questions_per_test')
    .eq('id', parsed.data.course_id)
    .maybeSingle();
  if (courseError || !course) {
    return NextResponse.json({ error: 'Select an existing course.' }, { status: 404 });
  }
  const courseQuestionCap = Number(course.questions_per_test);
  if (
    Number.isInteger(courseQuestionCap) && courseQuestionCap > 0 &&
    Math.max(parsed.data.exam_mode_question_count, parsed.data.test_mode_question_count) > courseQuestionCap
  ) {
    return NextResponse.json({ error: `Preset question counts cannot exceed this course's ${courseQuestionCap}-question limit.` }, { status: 400 });
  }

  const { data, error } = await getSupabaseAdmin()
    .from('assessment_options')
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) {
    console.error('[/api/manage/assessments] update failed:', error.message);
    return NextResponse.json({ error: error.message || 'Could not update assessment.' }, { status: 400 });
  }
  return NextResponse.json({ assessment: data });
}

/** Archive instead of deleting so historical session references remain auditable. */
export async function DELETE(_req: Request, { params }: Context) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;
  const { data, error } = await getSupabaseAdmin()
    .from('assessment_options')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Assessment option not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
