import { NextResponse } from 'next/server';
import { verifyStudentSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { finalizeExpiredSessions } from '@/lib/db/grading';
import { markAbandoned } from '@/lib/db/sessions';
import { normalizeStoredAnswers } from '@/lib/answers';
import { normalizeQuestionType } from '@/lib/question-answers';

interface QuestionOut {
  id: string;
  question_text: string;
  question_type: 'mcq' | 'german';
  options: { A: string; B: string; C: string; D: string };
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const student = await verifyStudentSession();
    if (!student) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get('sessionId');
    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId required.' }, { status: 400 });
    }

    try {
      await finalizeExpiredSessions();
    } catch {
      // best-effort
    }

    const { data: session, error: fetchErr } = await getSupabaseAdmin()
      .from('test_sessions')
      .select('id, student_id, submit_type, submitted_at, course_id, assessment_id, assessment_title_snapshot, assessment_type_snapshot, selected_level, run_mode, selected_duration_minutes, selected_question_count, last_heartbeat_at, started_at, question_order, ends_at, answers, paused_seconds, last_client_seq')
      .eq('id', sessionId)
      .maybeSingle();

    if (fetchErr || !session) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }
    if (session.student_id !== student.studentId) {
      return NextResponse.json({ error: 'Not your session.' }, { status: 403 });
    }

    if (session.submitted_at) {
      let resultId: string | null = null;
      if (session.submit_type !== 'abandoned') {
        const { data: result } = await getSupabaseAdmin()
          .from('test_results')
          .select('id')
          .eq('session_id', sessionId)
          .maybeSingle();
        resultId = result?.id ?? null;
      }
      return NextResponse.json({
        status: 'finished',
        sessionId: session.id,
        resultId,
        submitType: session.submit_type,
        submittedAt: session.submitted_at,
      });
    }

    // Check abandon rule.
    const { data: course } = await getSupabaseAdmin()
      .from('courses')
      .select('abandon_after_minutes')
      .eq('id', session.course_id)
      .maybeSingle();
    const abandonAfterMinutes = (course as any)?.abandon_after_minutes ?? 60;
    const now = new Date();
    const lastHb = session.last_heartbeat_at ? new Date(session.last_heartbeat_at).getTime() : null;
    const startedAt = session.started_at ? new Date(session.started_at).getTime() : null;
    const referenceMs = lastHb ?? startedAt ?? now.getTime();
    const inactiveMinutes = (now.getTime() - referenceMs) / 60000;

    if (abandonAfterMinutes > 0 && inactiveMinutes > abandonAfterMinutes) {
      await markAbandoned(sessionId);
      return NextResponse.json({
        status: 'finished',
        sessionId: session.id,
        resultId: null,
        submitType: 'abandoned',
        submittedAt: now.toISOString(),
      });
    }

    const questionOrder = (session.question_order as string[]) ?? [];
    const { data: questions } = await getSupabaseAdmin()
      .from('questions')
      .select('id, question_type, question_text, option_a, option_b, option_c, option_d')
      .in('id', questionOrder)
      .order('created_at');

    const qMap = new Map((questions as any[] | null)?.map((q) => [q.id, q]) ?? []);

    // Options always display in original order A-D = option_a-d. No option shuffling.
    const questionsOut: QuestionOut[] = questionOrder.map((id) => {
      const q = qMap.get(id);
      if (!q) return null;
      return {
        id: q.id,
        question_text: q.question_text,
        question_type: normalizeQuestionType(q.question_type),
        options: {
          A: q.option_a ?? '',
          B: q.option_b ?? '',
          C: q.option_c ?? '',
          D: q.option_d ?? '',
        },
      };
    }).filter(Boolean) as QuestionOut[];

    // Keep MCQ values as flat letters and return German text explicitly. No
    // correct_option or accepted answer is included in this student payload.
    const questionTypes = Object.fromEntries(
      (questions as any[] | null)?.map((q) => [
        q.id,
        normalizeQuestionType(q.question_type),
      ]) ?? [],
    );
    const normalizedAnswers = normalizeStoredAnswers(session.answers, questionTypes);
    const answers: Record<string, string | { text: string; seq: number }> = {};
    const answerSeqs: Record<string, number> = {};
    Object.entries(normalizedAnswers).forEach(([qId, answer]) => {
      if (questionTypes[qId] === 'german' && answer.text !== undefined) {
        answers[qId] = { text: answer.text, seq: answer.seq };
      } else if (answer.letter) {
        answers[qId] = answer.letter;
      }
      answerSeqs[qId] = answer.seq;
    });

    return NextResponse.json({
      status: 'active',
      sessionId: session.id,
      assessmentTitle: session.assessment_title_snapshot ?? null,
      assessmentType: session.assessment_type_snapshot ?? null,
      selectedLevel: session.selected_level ?? null,
      runMode: session.run_mode ?? null,
      selectedDurationMinutes: session.selected_duration_minutes ?? null,
      selectedQuestionCount: session.selected_question_count ?? null,
      endsAt: session.ends_at,
      serverNow: new Date().toISOString(),
      questions: questionsOut,
      questionOrder,
      submittedAt: session.submitted_at,
      answers,
      answerSeqs,
      lastClientSeq: session.last_client_seq ?? 0,
      pausedSeconds: session.paused_seconds ?? 0,
    });
  } catch (err: any) {
    console.error('[/api/test/session] error:', err);
    return NextResponse.json(
      { error: err.message || 'Could not load session.' },
      { status: 500 }
    );
  }
}
