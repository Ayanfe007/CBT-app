import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyStudentSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { gradeSession } from '@/lib/db/grading';
import { saveAnswers, markSubmitted } from '@/lib/db/sessions';
import { normalizeQuestionType, type QuestionType } from '@/lib/question-answers';
import type { OptionLetter, StoredAnswer } from '@/lib/answers';

const answerValueSchema = z.union([
  z.enum(['A', 'B', 'C', 'D']),
  z.string().max(5_000),
  z.object({
    letter: z.enum(['A', 'B', 'C', 'D']).optional(),
    text: z.string().max(5_000).optional(),
    seq: z.number().int().nonnegative(),
  }).refine(
    (answer) => (answer.letter ? 1 : 0) + (answer.text !== undefined ? 1 : 0) === 1,
    { message: 'Provide either an MCQ letter or German text.' },
  ),
]);

const answerEntry = z.object({
  sessionId: z.string().uuid(),
  answers: z.record(z.string(), answerValueSchema),
  clientSeq: z.number().int().nonnegative().default(0),
});

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const student = await verifyStudentSession();
    if (!student) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = answerEntry.safeParse(body);
    if (!parsed.success) {
      console.error('[/api/test/submit] validation failed. Received keys:', Object.keys(body ?? {}), parsed.error.issues);
      return NextResponse.json(
        { error: 'Invalid request.', field: parsed.error.issues[0]?.path.join('.') ?? 'courseId', reason: parsed.error.issues[0]?.message ?? 'Invalid input' },
        { status: 400 }
      );
    }

    const { data: session, error: fetchErr } = await getSupabaseAdmin()
      .from('test_sessions')
      .select('id, student_id, submitted_at, submit_type, ends_at, course_id, last_client_seq')
      .eq('id', parsed.data.sessionId)
      .maybeSingle();

    if (fetchErr || !session) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }
    if (session.student_id !== student.studentId) {
      return NextResponse.json({ error: 'Not your session.' }, { status: 403 });
    }

    // Idempotent: if already submitted, return the existing result.
    if (session.submitted_at) {
      const { data: result } = await getSupabaseAdmin()
        .from('test_results')
        .select('*')
        .eq('session_id', parsed.data.sessionId)
        .maybeSingle();
      return NextResponse.json({
        ok: true,
        alreadySubmitted: true,
        submittedAt: session.submitted_at,
        submitType: session.submit_type,
        graded: result
          ? {
              sessionId: parsed.data.sessionId,
              studentId: result.student_id,
              courseId: result.course_id,
              score: result.score,
              totalQuestions: result.total_questions,
              percentage: Number(result.percentage),
              passed: result.passed,
              timeTakenSeconds: result.time_taken_seconds,
              submitType: result.submit_type,
              pausedSeconds: result.paused_seconds ?? 0,
              disconnectCount: result.disconnect_count ?? 0,
              answers: {},
              questionOrder: [],
            }
          : null,
      });
    }

    // Load the course question types so a German answer such as "A" or "CPU"
    // is persisted as text, without relying on a string looking like an MCQ letter.
    const { data: questionRows, error: questionsError } = await getSupabaseAdmin()
      .from('questions')
      .select('id, question_type')
      .eq('course_id', session.course_id);
    if (questionsError) {
      console.error('[/api/test/submit] question lookup failed:', questionsError.message);
      return NextResponse.json({ error: 'Could not validate this attempt.' }, { status: 503 });
    }
    const questionTypes: Record<string, QuestionType> = Object.fromEntries(
      (questionRows ?? []).map((question) => [
        question.id,
        normalizeQuestionType(question.question_type),
      ]),
    );

    // Save incoming answers (merge with existing). MCQ flat letters retain
    // their original representation; German text uses an explicit text value.
    const answersWithSeq: Record<string, StoredAnswer> = {};
    let seq = Math.max(session.last_client_seq ?? 0, parsed.data.clientSeq);
    for (const [qId, rawAnswer] of Object.entries(parsed.data.answers)) {
      seq += 1;
      const isGerman = questionTypes[qId] === 'german';
      if (isGerman) {
        answersWithSeq[qId] = {
          text: typeof rawAnswer === 'string'
            ? rawAnswer
            : rawAnswer.text ?? '',
          seq,
        };
      } else if (typeof rawAnswer === 'string') {
        if (!/^[A-D]$/.test(rawAnswer)) {
          return NextResponse.json({ error: 'Invalid MCQ answer.' }, { status: 400 });
        }
        answersWithSeq[qId] = { letter: rawAnswer as OptionLetter, seq };
      } else if (rawAnswer.letter) {
        answersWithSeq[qId] = { letter: rawAnswer.letter, seq };
      } else {
        return NextResponse.json({ error: 'Invalid MCQ answer.' }, { status: 400 });
      }
    }

    await saveAnswers({
      sessionId: parsed.data.sessionId,
      studentId: student.studentId,
      answers: answersWithSeq,
      clientSeq: seq,
    });

    // If expired, still grade from saved answers — do not reject.
    const now = new Date();
    const endsAt = new Date(session.ends_at).getTime();
    const graceMs = 10 * 1000;
    const expired = now.getTime() > endsAt + graceMs;

    const submittedAt = now.toISOString();
    const submitType = 'manual';

    // Grade first (uses saved answers merged with payload).
    const graded = await gradeSession(parsed.data.sessionId, submitType, parsed.data.answers);
    if (!graded) {
      return NextResponse.json({ error: 'Could not grade session.' }, { status: 500 });
    }

    // Upsert result row (idempotent on session_id). Do this BEFORE marking session submitted.
    const { error: resultErr } = await getSupabaseAdmin()
      .from('test_results')
      .upsert(
        {
          session_id: parsed.data.sessionId,
          student_id: session.student_id,
          course_id: session.course_id,
          score: graded.score,
          total_questions: graded.totalQuestions,
          percentage: graded.percentage,
          passed: graded.passed,
          time_taken_seconds: graded.timeTakenSeconds,
          submit_type: submitType,
          paused_seconds: graded.pausedSeconds,
          disconnect_count: graded.disconnectCount,
          review_json: graded.reviewJson,
        },
        { onConflict: 'session_id' },
      );

    if (resultErr) {
      console.error('[/api/test/submit] result insert failed:', resultErr);
      return NextResponse.json(
        { error: 'Failed to save result: ' + resultErr.message },
        { status: 500 }
      );
    }

    // Mark session submitted only after result is saved.
    await markSubmitted({
      sessionId: parsed.data.sessionId,
      submitType: submitType as 'manual',
      submittedAt,
    });

    return NextResponse.json({
      ok: true,
      submittedAt,
      expired,
      graded: { ...graded, submitType },
    });
  } catch (err: any) {
    console.error('[/api/test/submit] error:', err);
    return NextResponse.json(
      { error: err.message || 'Submit failed.' },
      { status: 500 }
    );
  }
}
