import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getAcademicLevelFromCourseCode } from '@/lib/assessment-rules';

const courseSchema = z.object({
  course_code: z.string().min(1),
  title: z.string().min(1),
  duration_minutes: z.coerce.number().int().positive().default(30),
  questions_per_test: z.coerce.number().int().nonnegative().optional().nullable(),
  pass_mark_percent: z.coerce.number().int().min(0).max(100).default(50),
  max_attempts: z.coerce.number().int().positive().default(1),
  is_active: z.boolean().default(true),
  show_result_to_student: z.boolean().default(true),
  show_review_to_student: z.boolean().default(true),
  max_pause_minutes: z.coerce.number().int().nonnegative().default(20),
});

export const runtime = 'nodejs';

export async function GET() {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { data } = await getSupabaseAdmin()
    .from('courses')
    .select('*')
    .order('course_code');
  return NextResponse.json({ courses: data ?? [] });
}

export async function POST(req: Request) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const parsed = courseSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  }
  if (getAcademicLevelFromCourseCode(parsed.data.course_code) == null) {
    return NextResponse.json({ error: 'Course code must contain one three- or four-digit course number, for example CHM 101.' }, { status: 400 });
  }

  const { data: course, error } = await getSupabaseAdmin()
    .from('courses')
    .insert(parsed.data)
    .select()
    .single();
  if (error || !course) return NextResponse.json({ error: error?.message || 'Could not create course.' }, { status: 400 });

  const duration = Number(course.duration_minutes) || 30;
  const courseQuestionCap = Number(course.questions_per_test);
  const { error: assessmentError } = await getSupabaseAdmin()
    .from('assessment_options')
    .insert({
      course_id: course.id,
      title: 'General Test',
      assessment_type: 'test',
      is_active: course.is_active,
      allow_exam_mode: true,
      allow_test_mode: true,
      allow_custom_time: duration > 5,
      exam_mode_duration_minutes: duration,
      test_mode_duration_minutes: duration,
      max_duration_minutes: duration,
      min_custom_duration_minutes: 1,
      minimum_questions: 0,
      maximum_questions: Number.isInteger(courseQuestionCap) && courseQuestionCap > 0 ? courseQuestionCap : null,
      is_legacy_default: true,
    });
  if (assessmentError) {
    await getSupabaseAdmin().from('courses').delete().eq('id', course.id);
    console.error('[/api/manage/courses] default assessment create failed:', assessmentError.message);
    return NextResponse.json({ error: 'Course created settings could not be initialized. Confirm migration 009 has been applied, then retry.' }, { status: 503 });
  }

  return NextResponse.json({ course }, { status: 201 });
}
