import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyStudentSession } from '@/lib/auth/verify';
import { arePlannedCoursesValid, isValidCoursePlanLevel } from '@/lib/student-course-plan';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updatePlanSchema = z.object({
  level: z.number().int().refine(isValidCoursePlanLevel, 'Choose a valid academic level.'),
  courseIds: z.array(z.string().uuid()).max(100),
}).strict();

export async function PUT(req: Request) {
  const student = await verifyStudentSession();
  if (!student) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = updatePlanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid course plan.' }, { status: 400 });
  }

  const { level, courseIds } = parsed.data;
  let availableCourses: Array<{ id: string; course_code: string; is_active: boolean | null }> = [];
  if (courseIds.length > 0) {
    const { data, error } = await getSupabaseAdmin()
      .from('courses')
      .select('id, course_code, is_active')
      .in('id', courseIds);
    if (error) {
      console.error('[student-course-plan] course validation failed:', error.message);
      return NextResponse.json({ error: 'Could not verify the selected courses. Please try again.' }, { status: 503 });
    }
    availableCourses = data ?? [];
  }

  if (!arePlannedCoursesValid(level, courseIds, availableCourses)) {
    return NextResponse.json({ error: 'Choose only active courses from your selected level.' }, { status: 400 });
  }

  const { data: savedPlan, error: saveError } = await getSupabaseAdmin()
    .from('student_course_plans')
    .upsert({
      student_id: student.studentId,
      selected_level: level,
      planned_course_ids: courseIds,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'student_id' })
    .select('selected_level, planned_course_ids, updated_at')
    .single();

  if (saveError || !savedPlan) {
    console.error('[student-course-plan] save failed:', saveError?.message ?? 'No row returned.');
    return NextResponse.json({ error: 'Your course plan could not be saved. Please try again.' }, { status: 503 });
  }

  return NextResponse.json({
    plan: {
      level: savedPlan.selected_level,
      courseIds: savedPlan.planned_course_ids,
      updatedAt: savedPlan.updated_at,
    },
  });
}
