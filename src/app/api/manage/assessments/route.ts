import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { assessmentOptionSchema } from '@/lib/assessment-option-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { data, error } = await getSupabaseAdmin()
    .from('assessment_options')
    .select('*, courses(id, course_code, title, duration_minutes, questions_per_test, is_active)')
    .order('created_at', { ascending: false });
  if (error) {
    console.error('[/api/manage/assessments] list failed:', error.message);
    return NextResponse.json({ error: 'Assessment options are unavailable.' }, { status: 503 });
  }
  return NextResponse.json({ assessments: data ?? [] });
}

export async function POST(req: Request) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = assessmentOptionSchema.safeParse(body);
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
    .insert(parsed.data)
    .select('*')
    .single();
  if (error) {
    console.error('[/api/manage/assessments] create failed:', error.message);
    return NextResponse.json({ error: error.message || 'Could not create assessment.' }, { status: 400 });
  }
  return NextResponse.json({ assessment: data }, { status: 201 });
}
