import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyStudentSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { consumeDatabaseRateLimit } from '@/lib/rate-limit-db';
import { generateGroqExplanation } from '@/lib/groq';
import { normalizeStoredAnswers } from '@/lib/answers';
import {
  normalizeAnswerText,
  normalizeQuestionType,
} from '@/lib/question-answers';
import {
  buildReviewSnapshot,
  isReviewSnapshot,
  type ReviewSnapshotItem,
} from '@/lib/review';

const requestSchema = z.object({
  sessionId: z.string().uuid(),
  questionId: z.string().uuid(),
});

const EXPLANATION_RATE_LIMIT = {
  maxRequests: 10,
  windowSeconds: 60,
};

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const student = await verifyStudentSession();
    if (!student) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid session and question are required.' }, { status: 400 });
    }
    const { sessionId, questionId } = parsed.data;

    const { data: session, error: sessionError } = await getSupabaseAdmin()
      .from('test_sessions')
      .select('id, student_id, course_id, question_order, answers, submitted_at')
      .eq('id', sessionId)
      .maybeSingle();
    if (sessionError) {
      console.error('[/api/test/explanations] session lookup failed:', sessionError.message);
      return NextResponse.json({ error: 'Could not verify this attempt.' }, { status: 503 });
    }
    if (!session) {
      return NextResponse.json({ error: 'Attempt not found.' }, { status: 404 });
    }
    if (session.student_id !== student.studentId) {
      return NextResponse.json({ error: 'Not your attempt.' }, { status: 403 });
    }
    if (!session.submitted_at) {
      return NextResponse.json({ error: 'Submit the attempt before requesting an explanation.' }, { status: 409 });
    }

    const questionOrder = Array.isArray(session.question_order)
      ? session.question_order as string[]
      : [];
    if (!questionOrder.includes(questionId)) {
      return NextResponse.json({ error: 'Question not found in this attempt.' }, { status: 404 });
    }

    const { data: result, error: resultError } = await getSupabaseAdmin()
      .from('test_results')
      .select('id, session_id, student_id, course_id, review_json')
      .eq('session_id', sessionId)
      .eq('student_id', student.studentId)
      .maybeSingle();
    if (resultError) {
      console.error('[/api/test/explanations] result lookup failed:', resultError.message);
      return NextResponse.json({ error: 'Could not verify this result.' }, { status: 503 });
    }
    // A submitted session is enough for legacy attempts that predate a result
    // row. The review fallback below rebuilds the snapshot from saved answers.

    const { data: course } = await getSupabaseAdmin()
      .from('courses')
      .select('course_code')
      .eq('id', session.course_id)
      .maybeSingle();

    const { data: question, error: questionError } = await getSupabaseAdmin()
      .from('questions')
      .select('id, question_type, question_text, option_a, option_b, option_c, option_d, correct_option')
      .eq('id', questionId)
      .eq('course_id', session.course_id)
      .maybeSingle();
    if (questionError) {
      console.error('[/api/test/explanations] question lookup failed:', questionError.message);
      return NextResponse.json({ error: 'Could not load the question.' }, { status: 503 });
    }
    if (!question || normalizeQuestionType(question.question_type) !== 'german') {
      return NextResponse.json({ error: 'Explanations are available for German questions.' }, { status: 400 });
    }

    // Prefer the saved attempt snapshot. It is authoritative if an administrator
    // edits the question after the student submitted the attempt.
    let snapshotItem: ReviewSnapshotItem | undefined;
    if (result && isReviewSnapshot(result.review_json)) {
      snapshotItem = result.review_json.find((item) => item.question_id === questionId);
    }

    if (!snapshotItem) {
      const { data: questions, error: questionsError } = await getSupabaseAdmin()
        .from('questions')
        .select('id, question_type, question_text, option_a, option_b, option_c, option_d, correct_option')
        .eq('course_id', session.course_id);
      if (questionsError) {
        console.error('[/api/test/explanations] review fallback failed:', questionsError.message);
        return NextResponse.json({ error: 'Could not load the review.' }, { status: 503 });
      }
      const questionTypes = Object.fromEntries(
        (questions ?? []).map((row) => [row.id, normalizeQuestionType(row.question_type)]),
      );
      const answers = normalizeStoredAnswers(session.answers, questionTypes);
      const snapshot = buildReviewSnapshot(
        questionOrder,
        questions,
        answers,
        (session.answers && typeof session.answers === 'object' && !Array.isArray(session.answers)
          ? session.answers
          : {}) as Record<string, unknown>,
      );
      snapshotItem = snapshot.find((item) => item.question_id === questionId);
    }

    if (!snapshotItem || snapshotItem.question_type !== 'german') {
      return NextResponse.json({ error: 'Review item not found.' }, { status: 404 });
    }
    if (snapshotItem.answer_status === 'correct') {
      return NextResponse.json({ error: 'This answer is already correct.' }, { status: 400 });
    }
    if (snapshotItem.answer_status === 'unrecognized') {
      return NextResponse.json({ error: 'The saved answer could not be identified.' }, { status: 400 });
    }

    const studentAnswer = snapshotItem.student_answer?.trim() ?? '';
    // The pipe-delimited value is storage metadata, not an answer to explain.
    // Use the primary accepted answer in the tutor prompt when it is available.
    const correctAnswer = snapshotItem.accepted_answers[0]?.trim() || '';
    if (!correctAnswer) {
      return NextResponse.json({ error: 'The correct answer is unavailable.' }, { status: 409 });
    }
    const normalizedAnswer = normalizeAnswerText(studentAnswer) || 'blank';
    const groqModel = process.env.GROQ_MODEL?.trim();
    if (!process.env.GROQ_API_KEY || !groqModel) {
      return NextResponse.json({ error: 'AI explanations are not configured.' }, { status: 503 });
    }

    const { data: cached, error: cacheError } = await getSupabaseAdmin()
      .from('question_explanations')
      .select('explanation, model')
      .eq('question_id', questionId)
      .eq('normalized_answer', normalizedAnswer)
      .eq('model', groqModel)
      .maybeSingle();
    if (cacheError) {
      console.error('[/api/test/explanations] cache lookup failed:', cacheError.message);
    } else if (cached?.explanation) {
      return NextResponse.json({ explanation: cached.explanation, cached: true });
    }

    let rateLimit;
    try {
      rateLimit = await consumeDatabaseRateLimit({
        identity: `groq-explanation:${student.studentId}`,
        ...EXPLANATION_RATE_LIMIT,
      });
    } catch (error) {
      console.error('[/api/test/explanations] rate limit failed:', error);
      return NextResponse.json({ error: 'Explanation rate limiting is unavailable.' }, { status: 503 });
    }
    if (!rateLimit.allowed) {
      const retryAfter = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
      return NextResponse.json(
        { error: 'Too many explanation requests. Please try again later.', retryAfter },
        { status: 429 },
      );
    }

    // Audit the actual provider attempt before calling Groq. Failure to write an
    // audit row must not expose provider or database internals to the student.
    const { error: auditError } = await getSupabaseAdmin()
      .from('ai_usage')
      .insert({
        student_id: student.studentId,
        result_id: result?.id ?? null,
        question_id: questionId,
        model: groqModel,
      });
    if (auditError) {
      console.error('[/api/test/explanations] usage audit failed:', auditError.message);
    }

    let generated;
    try {
      generated = await generateGroqExplanation({
        courseCode: course?.course_code ?? '',
        questionType: snapshotItem.question_type,
        questionText: snapshotItem.question_text,
        studentAnswer: studentAnswer || 'No answer',
        correctAnswer,
      });
    } catch (error) {
      console.error('[/api/test/explanations] Groq request failed:', error);
      return NextResponse.json({ error: 'Could not generate an explanation right now.' }, { status: 502 });
    }

    const { error: cacheWriteError } = await getSupabaseAdmin()
      .from('question_explanations')
      .upsert({
        question_id: questionId,
        normalized_answer: normalizedAnswer,
        explanation: generated.explanation,
        model: generated.model,
        created_at: new Date().toISOString(),
      }, { onConflict: 'question_id,normalized_answer' });
    if (cacheWriteError) {
      console.error('[/api/test/explanations] cache write failed:', cacheWriteError.message);
    }

    return NextResponse.json({ explanation: generated.explanation, cached: false });
  } catch (error) {
    console.error('[/api/test/explanations] request failed:', error);
    return NextResponse.json({ error: 'Could not process the explanation request.' }, { status: 500 });
  }
}
