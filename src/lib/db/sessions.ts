import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  normalizeStoredAnswer,
  normalizeStoredAnswers,
  type StoredAnswer,
} from '@/lib/answers';
import { normalizeQuestionType, type QuestionType } from '@/lib/question-answers';

export interface TestSession {
  id: string;
  student_id: string;
  course_id: string;
  assessment_id: string | null;
  run_mode: 'exam' | 'test' | 'custom' | null;
  assessment_title_snapshot: string | null;
  assessment_type_snapshot: 'test' | 'exam' | null;
  selected_level: number | null;
  selected_duration_minutes: number | null;
  selected_question_count: number | null;
  question_order: string[];
  answers: Record<string, StoredAnswer | string>;
  started_at: string | null;
  ends_at: string | null;
  submitted_at: string | null;
  submit_type: string | null;
  tab_switch_count: number;
  last_heartbeat_at: string | null;
  paused_seconds: number;
  disconnect_count: number;
  last_client_seq: number;
}

export type SubmitType = 'manual' | 'auto_timeout' | 'admin_forced' | 'abandoned';

export async function createSession(input: {
  studentId: string;
  courseId: string;
  assessmentId: string;
  runMode: 'exam' | 'test' | 'custom';
  assessmentTitle: string;
  assessmentType: 'test' | 'exam';
  selectedLevel: number;
  selectedDurationMinutes: number;
  selectedQuestionCount: number;
  questionOrder: string[];
}) {
  const { data, error } = await getSupabaseAdmin().rpc('create_assessment_test_session', {
    p_student_id: input.studentId,
    p_course_id: input.courseId,
    p_assessment_id: input.assessmentId,
    p_run_mode: input.runMode,
    p_assessment_title_snapshot: input.assessmentTitle,
    p_assessment_type_snapshot: input.assessmentType,
    p_selected_level: input.selectedLevel,
    p_selected_duration_minutes: input.selectedDurationMinutes,
    p_selected_question_count: input.selectedQuestionCount,
    p_question_order: input.questionOrder,
  });

  if (error) throw error;
  if (!data) throw new Error('Could not initialize the assessment session.');
  return data as TestSession;
}

export async function getSession(sessionId: string): Promise<TestSession | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('test_sessions')
    .select('id, student_id, course_id, assessment_id, run_mode, assessment_title_snapshot, assessment_type_snapshot, selected_level, selected_duration_minutes, selected_question_count, question_order, answers, started_at, ends_at, submitted_at, submit_type, tab_switch_count, last_heartbeat_at, paused_seconds, disconnect_count, last_client_seq')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) throw error;
  return (data ?? null) as TestSession | null;
}

export async function saveAnswers(input: {
  sessionId: string;
  studentId: string;
  answers: Record<string, StoredAnswer | string>;
  clientSeq: number;
}) {
  const session = await getSession(input.sessionId);
  if (!session) throw new Error('Session not found');
  if (session.student_id !== input.studentId) throw new Error('Not your session.');
  if (session.submitted_at) {
    return { accepted: 0, lastClientSeq: session.last_client_seq ?? 0 };
  }

  const { data: questionRows, error: questionsError } = await getSupabaseAdmin()
    .from('questions')
    .select('id, question_type')
    .eq('course_id', session.course_id);
  if (questionsError) throw questionsError;

  const questionTypes: Record<string, QuestionType> = Object.fromEntries(
    (questionRows ?? []).map((question) => [
      question.id,
      normalizeQuestionType(question.question_type),
    ]),
  );
  const existing = normalizeStoredAnswers(session.answers, questionTypes);

  let maxSeq = session.last_client_seq ?? 0;
  let changed = false;

  for (const [qId, rawAnswer] of Object.entries(input.answers)) {
    const entrySeq = rawAnswer && typeof rawAnswer === 'object' ? rawAnswer.seq : 0;
    if (entrySeq > maxSeq) maxSeq = entrySeq;

    const questionType = questionTypes[qId] ?? 'mcq';
    const isBlankText =
      rawAnswer && typeof rawAnswer === 'object' &&
      typeof rawAnswer.text === 'string' && rawAnswer.text.trim().length === 0;

    // An explicitly cleared German response removes the previous saved value.
    if (questionType === 'german' && isBlankText) {
      const current = existing[qId];
      if (current && entrySeq >= current.seq) {
        delete existing[qId];
        changed = true;
      }
      continue;
    }

    if (
      questionType === 'mcq' &&
      rawAnswer && typeof rawAnswer === 'object' &&
      typeof rawAnswer.text === 'string'
    ) {
      throw new Error('Invalid answer.');
    }
    const answer = normalizeStoredAnswer(rawAnswer, questionType);
    if (!answer) throw new Error('Invalid answer.');

    const cur = existing[qId];
    if (!cur || entrySeq > cur.seq) {
      existing[qId] = answer;
      changed = true;
    }
  }

  if (input.clientSeq > maxSeq) maxSeq = input.clientSeq;

  if (!changed && maxSeq === session.last_client_seq) {
    return { accepted: 0, lastClientSeq: session.last_client_seq };
  }

  const { error } = await getSupabaseAdmin()
    .from('test_sessions')
    .update({
      answers: existing,
      last_client_seq: maxSeq,
      last_heartbeat_at: new Date().toISOString(),
    })
    .eq('id', input.sessionId)
    .is('submitted_at', null);

  if (error) throw error;
  return { accepted: changed ? Object.keys(input.answers).length : 0, lastClientSeq: maxSeq };
}

export async function heartbeat(input: {
  sessionId: string;
  clientSeq: number;
}): Promise<{
  serverNow: string;
  endsAt: string;
  pausedSeconds: number;
  disconnectCount: number;
  remainingAllowanceSeconds: number;
  allowanceExhausted: boolean;
}> {
  const session = await getSession(input.sessionId);
  if (!session) throw new Error('Session not found');

  const { data: course } = await getSupabaseAdmin()
    .from('courses')
    .select('max_pause_minutes, duration_minutes')
    .eq('id', session.course_id)
    .single();

  const maxPauseMinutes = course?.max_pause_minutes ?? 20;
  const maxPauseSeconds = maxPauseMinutes * 60;

  const now = new Date();
  const serverNow = now.toISOString();
  let endsAt = new Date(session.ends_at ?? now).getTime();
  let pausedSeconds = session.paused_seconds ?? 0;
  let disconnectCount = session.disconnect_count ?? 0;
  let allowanceExhausted = false;

  const lastHb = session.last_heartbeat_at ? new Date(session.last_heartbeat_at).getTime() : null;

  if (lastHb !== null) {
    const gapMs = now.getTime() - lastHb;
    const gapSeconds = gapMs / 1000;

    if (gapSeconds > 45) {
      disconnectCount += 1;
      const pauseSeconds = Math.max(0, gapSeconds - 15);
      const remaining = maxPauseSeconds - pausedSeconds;
      const actualPause = Math.min(pauseSeconds, remaining);
      pausedSeconds += actualPause;
      endsAt += actualPause * 1000;
      if (actualPause < pauseSeconds) allowanceExhausted = true;
    }
  }

  const remainingAllowanceSeconds = Math.max(0, maxPauseSeconds - pausedSeconds);

  const { error } = await getSupabaseAdmin()
    .from('test_sessions')
    .update({
      last_heartbeat_at: serverNow,
      paused_seconds: pausedSeconds,
      disconnect_count: disconnectCount,
      ends_at: new Date(endsAt).toISOString(),
    } as any)
    .eq('id', input.sessionId);

  if (error) throw error;

  return {
    serverNow,
    endsAt: new Date(endsAt).toISOString(),
    pausedSeconds,
    disconnectCount,
    remainingAllowanceSeconds,
    allowanceExhausted,
  };
}

export async function markSubmitted(input: {
  sessionId: string;
  submitType: SubmitType;
  submittedAt: string;
}) {
  // Answer data is saved/merged before grading. Do not replace it here: the
  // auto-submit timer can hold an older client closure with an empty answer map.
  const { error } = await getSupabaseAdmin()
    .from('test_sessions')
    .update({
      submitted_at: input.submittedAt,
      submit_type: input.submitType,
    } as any)
    .eq('id', input.sessionId);

  if (error) throw error;
}

export async function forceSubmit(sessionId: string) {
  return markSubmitted({
    sessionId,
    submitType: 'admin_forced',
    submittedAt: new Date().toISOString(),
  });
}

export async function extendTime(sessionId: string, minutes: number) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) {
    throw new Error('Extension must be between 1 and 60 minutes.');
  }
  const { data, error } = await getSupabaseAdmin().rpc('extend_test_session_time', {
    p_session_id: sessionId,
    p_minutes: minutes,
  });
  if (error) throw new Error(error.message || 'Could not extend the session.');
  if (!data) throw new Error('Session not found or already submitted.');
  return { endsAt: data as string };
}

export async function resetAttempt(sessionId: string) {
  await getSupabaseAdmin().from('test_results').delete().eq('session_id', sessionId);
  const { error } = await getSupabaseAdmin().from('test_sessions').delete().eq('id', sessionId);
  if (error) throw error;
}

export async function markAbandoned(sessionId: string) {
  const submittedAt = new Date().toISOString();
  const { error } = await getSupabaseAdmin()
    .from('test_sessions')
    .update({ submitted_at: submittedAt, submit_type: 'abandoned' })
    .eq('id', sessionId);
  if (error) throw error;
  return { submittedAt, submitType: 'abandoned' };
}
