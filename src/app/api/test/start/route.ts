import { NextResponse } from 'next/server';
import { verifyStudentSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createSession } from '@/lib/db/sessions';
import { shuffle } from '@/lib/shuffle';
import { finalizeExpiredSessions } from '@/lib/db/grading';
import { normalizeQuestionType } from '@/lib/question-answers';
import { startTestSchema } from '@/lib/validators';
import {
  getAcademicLevelFromCourseCode,
  getCustomDurationBounds,
  getQuestionCountBounds,
  isAssessmentAvailable,
  isValidCustomDuration,
  resolveQuestionCountForMode,
} from '@/lib/assessment-rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function unavailable(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(req: Request) {
  try {
    const student = await verifyStudentSession();
    if (!student) return unavailable('Not authenticated.', 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return unavailable('Invalid JSON body.');
    }

    const parsed = startTestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({
        error: 'Choose a valid level, course, assessment, mode, duration, and question count.',
        field: parsed.error.issues[0]?.path.join('.') ?? 'courseId',
      }, { status: 400 });
    }

    const selection = parsed.data;
    const studentId = student.studentId;

    const { data: course, error: courseError } = await getSupabaseAdmin()
      .from('courses')
      .select('*')
      .eq('id', selection.courseId)
      .maybeSingle();
    if (courseError) {
      console.error('[/api/test/start] course lookup failed:', courseError.message);
      return unavailable('Course selection is temporarily unavailable.', 503);
    }
    if (!course) return unavailable('Course not found.', 404);
    if (!course.is_active) return unavailable('This course is currently closed.', 403);

    const computedLevel = getAcademicLevelFromCourseCode(course.course_code ?? '');
    if (computedLevel == null || computedLevel !== selection.level) {
      return unavailable('The selected course does not match the selected academic level.', 400);
    }

    const { data: assignment, error: assignmentError } = await getSupabaseAdmin()
      .from('course_assignments')
      .select('attempts_override')
      .eq('student_id', studentId)
      .eq('course_id', selection.courseId)
      .maybeSingle();
    if (assignmentError) {
      console.error('[/api/test/start] attempt-limit lookup failed:', assignmentError.message);
      return unavailable('Your course attempt limit could not be checked.', 503);
    }

    const { data: assessment, error: assessmentError } = await getSupabaseAdmin()
      .from('assessment_options')
      .select('*')
      .eq('id', selection.assessmentId)
      .eq('course_id', selection.courseId)
      .maybeSingle();
    if (assessmentError) {
      console.error('[/api/test/start] assessment lookup failed:', assessmentError.message);
      return unavailable('Assessment configuration is unavailable. Ask an administrator to check setup.', 503);
    }
    if (!assessment) return unavailable('Assessment option not found for this course.', 404);
    if (!isAssessmentAvailable(assessment)) {
      return unavailable('This assessment is not currently available.', 403);
    }

    if (selection.mode === 'exam' && assessment.allow_exam_mode !== true) {
      return unavailable('Exam Mode is not enabled for this assessment.', 403);
    }
    if (selection.mode === 'test' && assessment.allow_test_mode !== true) {
      return unavailable('Test Mode is not enabled for this assessment.', 403);
    }
    if (selection.mode === 'custom' && assessment.allow_custom_time !== true) {
      return unavailable('Custom Time is not enabled for this assessment.', 403);
    }

    const maxDurationMinutes = Number(assessment.max_duration_minutes);
    const minCustomDurationMinutes = Number(assessment.min_custom_duration_minutes ?? 1);
    let selectedDurationMinutes: number;

    if (selection.mode === 'custom') {
      const customBounds = getCustomDurationBounds(maxDurationMinutes, minCustomDurationMinutes);
      if (!customBounds) {
        return unavailable('Custom Time is unavailable because this assessment has no valid custom duration range.', 409);
      }
      const customDuration = selection.customDurationMinutes;
      if (!isValidCustomDuration(customDuration ?? NaN, maxDurationMinutes, minCustomDurationMinutes)) {
        return unavailable(`Custom duration must be between ${customBounds.minMinutes} and ${customBounds.maxMinutes} minutes.`, 400);
      }
      selectedDurationMinutes = customDuration!;
    } else {
      selectedDurationMinutes = Number(
        selection.mode === 'exam'
          ? assessment.exam_mode_duration_minutes
          : assessment.test_mode_duration_minutes,
      );
      if (
        !Number.isInteger(selectedDurationMinutes) ||
        selectedDurationMinutes < 1 ||
        selectedDurationMinutes > maxDurationMinutes
      ) {
        return unavailable('The selected mode has an invalid administrator-configured duration.', 409);
      }
    }

    try {
      await finalizeExpiredSessions();
    } catch {
      // Best-effort cleanup; the authoritative attempt checks below still run.
    }

    const { data: sessions, error: sessionsError } = await getSupabaseAdmin()
      .from('test_sessions')
      .select('id, submitted_at, submit_type')
      .eq('student_id', studentId)
      .eq('course_id', selection.courseId);
    if (sessionsError) {
      console.error('[/api/test/start] session lookup failed:', sessionsError.message);
      return unavailable('Attempt history could not be checked.', 503);
    }

    const sessionList = sessions ?? [];
    const activeAttempt = sessionList.find(
      (session) => !session.submitted_at && session.submit_type !== 'abandoned',
    );
    if (activeAttempt) {
      return NextResponse.json({
        error: 'You already have an active attempt for this course. Resume it from your dashboard.',
        resumeSessionId: activeAttempt.id,
      }, { status: 409 });
    }

    const completedAttempts = sessionList.filter(
      (session) => session.submitted_at && session.submit_type !== 'abandoned',
    ).length;
    const maxAttempts = assignment?.attempts_override ?? course.max_attempts ?? 1;
    if (completedAttempts >= maxAttempts) {
      return unavailable('Maximum attempts reached for this course.', 403);
    }

    const questions: Array<{
      id: string;
      question_type: string | null;
      question_text: string;
      option_a: string | null;
      option_b: string | null;
      option_c: string | null;
      option_d: string | null;
    }> = [];
    const questionPageSize = 500;
    for (let offset = 0; ; offset += questionPageSize) {
      const { data: questionPage, error: questionsError } = await getSupabaseAdmin()
        .from('questions')
        .select('id, question_type, question_text, option_a, option_b, option_c, option_d')
        .eq('course_id', selection.courseId)
        .order('id', { ascending: true })
        .range(offset, offset + questionPageSize - 1);
      if (questionsError) {
        console.error('[/api/test/start] question lookup failed:', questionsError.message);
        return unavailable('Question bank is temporarily unavailable.', 503);
      }
      const page = questionPage ?? [];
      questions.push(...page);
      if (page.length < questionPageSize) break;
    }
    const questionBounds = getQuestionCountBounds(
      Number(assessment.minimum_questions ?? 0),
      questions.length,
      assessment.maximum_questions == null ? null : Number(assessment.maximum_questions),
      course.questions_per_test == null ? null : Number(course.questions_per_test),
    );
    if (!questionBounds) {
      return unavailable(
        'There are not enough eligible questions to meet the administrator minimum for this assessment.',
        409,
      );
    }
    const configuredPresetQuestionCount = selection.mode === 'exam'
      ? Number(assessment.exam_mode_question_count)
      : selection.mode === 'test'
        ? Number(assessment.test_mode_question_count)
        : null;
    const selectedQuestionCount = resolveQuestionCountForMode(
      selection.mode,
      selection.questionCount,
      configuredPresetQuestionCount,
      questionBounds,
    );

    if (selectedQuestionCount == null) {
      if (selection.mode !== 'custom' && selection.questionCount !== configuredPresetQuestionCount) {
        return unavailable(
          `The question count for ${selection.mode === 'exam' ? 'Exam Mode' : 'Test Mode'} is fixed by the administrator.`,
          400,
        );
      }
      if (selection.mode !== 'custom') {
        return unavailable('The administrator preset question count exceeds the allowed question limits or available pool.', 409);
      }
      return unavailable(
        `Choose a whole number of questions greater than ${questionBounds.minExclusive} and no greater than ${questionBounds.maxInclusive}.`,
        400,
      );
    }

    const selectedQuestions = shuffle(questions).slice(0, selectedQuestionCount);
    const orderedQuestions = shuffle(selectedQuestions);
    const questionOrder = orderedQuestions.map((question) => question.id);

    const sessionRow = await createSession({
      studentId,
      courseId: selection.courseId,
      assessmentId: assessment.id,
      runMode: selection.mode,
      assessmentTitle: assessment.title,
      assessmentType: assessment.assessment_type,
      selectedLevel: selection.level,
      selectedDurationMinutes,
      selectedQuestionCount,
      questionOrder,
    });
    if (!sessionRow.started_at || !sessionRow.ends_at) {
      throw new Error('The assessment timer could not be initialized.');
    }
    const startedAtIso = sessionRow.started_at;
    const endsAt = sessionRow.ends_at;

    const questionsById = new Map(orderedQuestions.map((question) => [question.id, question]));
    const questionsOut = questionOrder.map((id) => {
      const question = questionsById.get(id)!;
      return {
        id: question.id,
        question_text: question.question_text,
        question_type: normalizeQuestionType(question.question_type),
        options: {
          A: question.option_a ?? '',
          B: question.option_b ?? '',
          C: question.option_c ?? '',
          D: question.option_d ?? '',
        },
      };
    });

    return NextResponse.json({
      sessionId: sessionRow.id,
      startedAt: startedAtIso,
      endsAt,
      assessmentTitle: assessment.title,
      assessmentType: assessment.assessment_type,
      mode: selection.mode,
      durationMinutes: selectedDurationMinutes,
      questionCount: selectedQuestionCount,
      questions: questionsOut,
    });
  } catch (err: any) {
    console.error('[/api/test/start] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Could not start assessment.' },
      { status: 500 },
    );
  }
}
