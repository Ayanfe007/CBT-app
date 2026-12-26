import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { normalizeStoredAnswers } from '@/lib/answers';
import { normalizeQuestionType } from '@/lib/question-answers';
import {
  buildReviewSnapshot,
  isReviewSnapshot,
  type ReviewSnapshot,
} from '@/lib/review';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await verifyAdminSession())) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const { id } = await params;
    const { data: result, error: resultErr } = await getSupabaseAdmin()
      .from('test_results')
      .select('*, students(full_name, login_id), courses(course_code, title)')
      .eq('id', id)
      .maybeSingle();

    if (resultErr) throw resultErr;
    if (!result) {
      return NextResponse.json({ error: 'Result not found.' }, { status: 404 });
    }

    const { data: session, error: sessionErr } = await getSupabaseAdmin()
      .from('test_sessions')
      .select('question_order, answers')
      .eq('id', result.session_id)
      .maybeSingle();

    if (sessionErr) throw sessionErr;
    if (!session) {
      return NextResponse.json({ error: 'Test session not found.' }, { status: 404 });
    }

    const { data: questions, error: questionsErr } = await getSupabaseAdmin()
      .from('questions')
      .select('id, question_type, question_text, option_a, option_b, option_c, option_d, correct_option')
      .eq('course_id', result.course_id);

    if (questionsErr) throw questionsErr;

    const questionOrder = (session.question_order as string[] | null) ?? [];
    const rawAnswerMap =
      session.answers && typeof session.answers === 'object' && !Array.isArray(session.answers)
        ? session.answers as Record<string, unknown>
        : {};
    const questionTypes = Object.fromEntries(
      (questions ?? []).map((question) => [
        question.id,
        normalizeQuestionType(question.question_type),
      ]),
    );
    const answers = normalizeStoredAnswers(rawAnswerMap, questionTypes);

    const snapshot: ReviewSnapshot = isReviewSnapshot(result.review_json)
      ? result.review_json
      : buildReviewSnapshot(questionOrder, questions, answers, rawAnswerMap);

    const breakdown = snapshot.map((item) => ({
      questionId: item.question_id,
      questionNumber: item.question_number,
      questionType: item.question_type,
      questionText: item.question_text,
      studentAnswer: item.student_answer,
      correctAnswer: item.correct_answer,
      acceptedAnswers: item.accepted_answers,
      answerStatus: item.answer_status,
      isCorrect: item.is_correct,
      options: item.options,
    }));

    const questionIdSet = new Set(questionOrder);
    const savedAnswerKeys = Object.keys(rawAnswerMap);
    const answered = breakdown.filter((item) => item.answerStatus === 'correct' || item.answerStatus === 'incorrect').length;
    const unanswered = breakdown.filter((item) => item.answerStatus === 'unanswered').length;
    const unrecognized = breakdown.filter((item) => item.answerStatus === 'unrecognized').length;
    const answerSummary = {
      total: questionOrder.length,
      answered,
      unanswered,
      unrecognized,
      orphaned: savedAnswerKeys.filter((qId) => !questionIdSet.has(qId)).length,
    };

    return NextResponse.json({ result, breakdown, answerSummary });
  } catch (err: any) {
    console.error('[/api/manage/results/[id]/breakdown] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Could not load result breakdown.' },
      { status: 500 }
    );
  }
}
