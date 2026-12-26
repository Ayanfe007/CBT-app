import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { verifyStudentSession } from '@/lib/auth/verify';
import { finalizeExpiredSessions } from '@/lib/db/grading';
import { filterPlannedCourseIds, isValidCoursePlanLevel } from '@/lib/student-course-plan';
import { getGoogleDriveFolderUrl } from '@/lib/past-questions';
import { redirect } from 'next/navigation';
import AssessmentSelectionFlow from './assessment-selection-flow';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const student = await verifyStudentSession();
  if (!student) redirect('/login');

  try {
    await finalizeExpiredSessions();
  } catch {
    // Best-effort cleanup before showing current attempt state.
  }

  // Students choose from every active course; assignments remain available for
  // per-student attempt overrides, but are no longer an access gate.
  const { data: courseRows, error: courseError } = await getSupabaseAdmin()
    .from('courses')
    .select('id, course_code, title, duration_minutes, questions_per_test, is_active, show_result_to_student, max_attempts')
    .order('course_code');

  if (courseError) {
    console.error('[dashboard] courses could not be loaded:', courseError.message);
    return (
      <main className="mx-auto max-w-3xl p-6">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-xl font-bold text-red-900">Dashboard unavailable</h1>
          <p className="mt-2 text-sm text-red-700">Available courses could not be loaded. Please try again or contact an administrator.</p>
        </div>
      </main>
    );
  }

  const coursesFromDb = courseRows ?? [];
  const courseIds = coursesFromDb.map((course) => course.id as string);
  const [assignmentResult, sessionResult, coursePlanResult] = await Promise.all([
    getSupabaseAdmin()
      .from('course_assignments')
      .select('course_id, attempts_override')
      .eq('student_id', student.studentId),
    getSupabaseAdmin()
      .from('test_sessions')
      .select('id, course_id, submitted_at, submit_type')
      .eq('student_id', student.studentId),
    getSupabaseAdmin()
      .from('student_course_plans')
      .select('selected_level, planned_course_ids')
      .eq('student_id', student.studentId)
      .maybeSingle(),
  ]);

  if (assignmentResult.error) {
    console.error('[dashboard] attempt overrides could not be loaded:', assignmentResult.error.message);
  }
  if (coursePlanResult.error) {
    console.error('[dashboard] saved course plan could not be loaded:', coursePlanResult.error.message);
  }

  let savedPlan: { level: number; courseIds: string[] } | null = null;
  const storedLevel = coursePlanResult.data?.selected_level;
  const storedCourseIds = coursePlanResult.data?.planned_course_ids;
  if (
    Number.isInteger(storedLevel) &&
    isValidCoursePlanLevel(storedLevel) &&
    Array.isArray(storedCourseIds)
  ) {
    const level = Number(storedLevel);
    savedPlan = {
      level,
      courseIds: filterPlannedCourseIds(level, storedCourseIds as string[], coursesFromDb),
    };
  }

  let sessions: any[] = [];
  if (sessionResult.error) {
    console.error('[dashboard] attempt history unavailable:', sessionResult.error.message);
  } else {
    sessions = sessionResult.data ?? [];
  }

  const overrides = new Map<string, number | null>();
  for (const assignment of assignmentResult.data ?? []) {
    overrides.set(assignment.course_id, assignment.attempts_override);
  }

  let assessments: any[] = [];
  let assessmentLoadError: string | undefined;
  if (courseIds.length > 0) {
    const assessmentResult = await getSupabaseAdmin()
      .from('assessment_options')
      .select('id, course_id, title, assessment_type, is_active, available_from, available_until, allow_exam_mode, allow_test_mode, allow_custom_time, exam_mode_duration_minutes, test_mode_duration_minutes, exam_mode_question_count, test_mode_question_count, max_duration_minutes, min_custom_duration_minutes, minimum_questions, maximum_questions')
      .in('course_id', courseIds)
      .order('created_at');
    if (assessmentResult.error) {
      console.error('[dashboard] assessment options unavailable:', assessmentResult.error.message);
      assessmentLoadError = 'The assessment database setup is unavailable. Ask an administrator to verify migration 011 and the assessment options.';
    } else {
      assessments = assessmentResult.data ?? [];
    }
  }

  const activeCourses = coursesFromDb.filter((course) => course.is_active === true);
  const questionCountEntries = await Promise.all(activeCourses.map(async (course) => {
    const { count, error } = await getSupabaseAdmin()
      .from('questions')
      .select('id', { count: 'exact', head: true })
      .eq('course_id', course.id);
    if (error) {
      console.error('[dashboard] question count unavailable:', error.message);
      return [course.id, 0] as const;
    }
    return [course.id, count ?? 0] as const;
  }));
  const questionCounts = Object.fromEntries(questionCountEntries);

  const sessionsByCourse = new Map<string, any[]>();
  for (const session of sessions) {
    const existing = sessionsByCourse.get(session.course_id) ?? [];
    existing.push(session);
    sessionsByCourse.set(session.course_id, existing);
  }

  const courses = coursesFromDb.map((course: any) => {
    const courseSessions = sessionsByCourse.get(course.id) ?? [];
    const submitted = courseSessions.filter((session) => session.submitted_at && session.submit_type !== 'abandoned');
    const inProgress = courseSessions.find((session) => !session.submitted_at && session.submit_type !== 'abandoned');
    const latest = [...submitted].sort((a, b) =>
      new Date(b.submitted_at ?? 0).getTime() - new Date(a.submitted_at ?? 0).getTime(),
    )[0];
    return {
      id: course.id,
      course_code: course.course_code,
      title: course.title ?? '',
      duration_minutes: course.duration_minutes,
      questions_per_test: course.questions_per_test,
      is_active: course.is_active === true,
      show_result_to_student: course.show_result_to_student !== false,
      max_attempts: overrides.get(course.id) ?? course.max_attempts ?? 1,
      attempts_used: submitted.length,
      in_progress_session_id: inProgress?.id ?? null,
      latest_result_session_id: latest?.id ?? null,
    };
  });

  return (
    <AssessmentSelectionFlow
      courses={courses}
      assessments={assessments}
      questionCounts={questionCounts}
      assessmentLoadError={assessmentLoadError}
      initialPlan={savedPlan}
      pastQuestionsUrl={getGoogleDriveFolderUrl(process.env.PAST_QUESTIONS_DRIVE_URL)}
    />
  );
}
