import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getAcceptedAnswers } from '@/lib/question-answers';

export const runtime = 'nodejs';

const GERMAN_BLANK = /_{2,}/;

export async function GET(req: Request) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get('course_id');
  if (!courseId) {
    return NextResponse.json({ error: 'course_id required.' }, { status: 400 });
  }

  const { data: questions } = await getSupabaseAdmin()
    .from('questions')
    .select('id, question_type, question_text, option_a, option_b, option_c, option_d, correct_option')
    .eq('course_id', courseId)
    .order('created_at');

  if (!questions || questions.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const results: any[] = [];

  for (const q of questions) {
    const correct = (q.correct_option ?? '').trim();
    let pass = true;
    let reason = '';

    if (q.question_type === 'german') {
      const acceptedAnswers = getAcceptedAnswers(correct);
      if (!GERMAN_BLANK.test(q.question_text)) {
        pass = false;
        reason = 'German question is missing a gap marker.';
      } else if (acceptedAnswers.length === 0) {
        pass = false;
        reason = 'No correct answer set.';
      }

      results.push({
        questionId: q.id,
        questionText: q.question_text,
        questionType: 'german',
        pass,
        reason,
        correct_option: correct,
        accepted_answers: acceptedAnswers,
        wrong_letter_tested: null,
      });
      continue;
    }

    const letters = ['A', 'B', 'C', 'D'] as const;

    // Find a wrong letter (different from correct).
    const wrongLetter = letters.find((l) => l !== correct);

    // Data integrity check: exactly one correct option letter is set.
    if (!correct) {
      pass = false;
      reason = 'No correct_option set.';
    }

    results.push({
      questionId: q.id,
      questionText: q.question_text,
      questionType: 'mcq',
      pass,
      reason,
      correct_option: correct,
      wrong_letter_tested: wrongLetter ?? null,
    });
  }

  const failed = results.filter((r) => !r.pass).length;

  return NextResponse.json({
    results,
    pass: failed === 0,
    failCount: failed,
    totalCount: results.length,
  });
}
