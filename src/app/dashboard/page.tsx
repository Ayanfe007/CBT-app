import { supabaseAdmin } from '@/lib/supabase/admin';
import { verifyStudentSession } from '@/lib/auth/verify';
import { finalizeExpiredSessions } from '@/lib/db/grading';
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

  const { data: assignments, error: assignmentError } = await supabaseAdmin
    .from('course_assignments')
    .select(`
      attempts_override,
      courses (
        id, course_code, title, duration_minutes, questions_per_test,
        is_active, show_result_to_student, max_attempts
      )
    `)
    .eq('student_id', student.studentId);

  if (assignmentError) {
    console.error('[dashboard] assignments could not be loaded:', assignmentError.message);
    return (
      <main className="mx-auto max-w-3xl p-6">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-xl font-bold text-red-900">Dashboard unavailable</h1>
          <p className="mt-2 text-sm text-red-700">Your assigned courses could not be loaded. Please try again or contact an administrator.</p>
        </div>
      </main>
    );
  }

  const assigned = (assignments ?? []).map((row: any) => ({
    assignment: row,
    course: Array.isArray(row.courses) ? row.courses[0] : row.courses,
  })).filter((row: any) => row.course);
  const courseIds = assigned.map((row: any) => row.course.id as string);

  let assessments: any[] = [];
  let assessmentLoadError: string | undefined;
  let sessions: any[] = [];
  if (courseIds.length > 0) {
    const [assessmentResult, sessionResult] = await Promise.all([
      supabaseAdmin
        .from('assessment_options')
        .select('id, course_id, title, assessment_type, is_active, available_from, available_until, allow_exam_mode, allow_test_mode, allow_custom_time, exam_mode_duration_minutes, test_mode_duration_minutes, max_duration_minutes, min_custom_duration_minutes, minimum_questions, maximum_questions')
        .in('course_id', courseIds)
        .order('created_at'),
      supabaseAdmin
        .from('test_sessions')
        .select('id, course_id, submitted_at, submit_type')
        .eq('student_id', student.studentId),
    ]);

    if (assessmentResult.error) {
      console.error('[dashboard] assessment options unavailable:', assessmentResult.error.message);
      assessmentLoadError = 'The assessment database setup is unavailable. Ask an administrator to apply migration 009 and check assessment options.';
    } else {
      assessments = assessmentResult.data ?? [];
    }
    if (sessionResult.error) {
      console.error('[dashboard] attempt history unavailable:', sessionResult.error.message);
    } else {
      sessions = sessionResult.data ?? [];
    }
  }

  const questionCountEntries = await Promise.all(assigned.map(async ({ course }: any) => {
    const { count, error } = await supabaseAdmin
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

  const courses = assigned.map(({ assignment, course }: any) => {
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
      max_attempts: assignment.attempts_override ?? course.max_attempts ?? 1,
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
    />
  );
}
