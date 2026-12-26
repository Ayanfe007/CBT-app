import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { verifyStudentSession } from '@/lib/auth/verify';
import { gradeSession } from '@/lib/db/grading';
import { normalizeStoredAnswers } from '@/lib/answers';
import { normalizeQuestionType, type QuestionType } from '@/lib/question-answers';
import {
  buildReviewSnapshot,
  isReviewSnapshot,
  type ReviewSnapshot,
} from '@/lib/review';
import { redirect } from 'next/navigation';
import CourseStartButton from '@/app/dashboard/course-start-button';
import FeedbackForm from './feedback-form';
import ExplanationButton from './explanation-button';

export const dynamic = 'force-dynamic';

interface ReviewItem {
  questionId: string;
  questionNumber: number;
  questionType: QuestionType;
  questionText: string;
  options: { A: string; B: string; C: string; D: string };
  studentAnswer: string | null;
  correctAnswer: string | null;
  acceptedAnswers: string[];
  answerStatus: 'correct' | 'incorrect' | 'unanswered' | 'unrecognized';
  isCorrect: boolean;
}

function toReviewItems(snapshot: ReviewSnapshot): ReviewItem[] {
  return snapshot.map((item) => ({
    questionId: item.question_id,
    questionNumber: item.question_number,
    questionType: item.question_type,
    questionText: item.question_text,
    options: item.options,
    studentAnswer: item.student_answer,
    correctAnswer: item.correct_answer,
    acceptedAnswers: item.accepted_answers,
    answerStatus: item.answer_status,
    isCorrect: item.is_correct,
  }));
}

export default async function ResultPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const student = await verifyStudentSession();
  if (!student) redirect('/login');

  const { data: session, error: fetchErr } = await getSupabaseAdmin()
    .from('test_sessions')
    .select('id, student_id, course_id, assessment_id, assessment_title_snapshot, assessment_type_snapshot, selected_level, run_mode, selected_duration_minutes, selected_question_count, question_order, answers, submitted_at, submit_type, courses(*)')
    .eq('id', sessionId)
    .maybeSingle();

  if (fetchErr || !session) {
    redirect('/dashboard');
  }
  const s = session as any;
  if (s.student_id !== student.studentId) {
    redirect('/dashboard');
  }

  const course = s.courses as any;
  const showResult = course.show_result_to_student !== false;
  const showReview = course.show_review_to_student !== false;

  if (!s.submitted_at) {
    redirect(`/test/${sessionId}`);
  }

  // Count completed (non-abandoned) attempts for this student + course to determine retake eligibility.
  const { data: allSessions } = await getSupabaseAdmin()
    .from('test_sessions')
    .select('id, submitted_at, submit_type')
    .eq('student_id', student.studentId)
    .eq('course_id', s.course_id);

  const completedAttempts = (allSessions ?? []).filter(
    (x: any) => x.submitted_at && x.submit_type !== 'abandoned'
  ).length;
  const { data: assignment } = await getSupabaseAdmin()
    .from('course_assignments')
    .select('attempts_override')
    .eq('student_id', student.studentId)
    .eq('course_id', s.course_id)
    .maybeSingle();
  const maxAttempts = assignment?.attempts_override ?? course.max_attempts ?? 1;
  const canRetake =
    completedAttempts < maxAttempts && course.is_active && s.submit_type !== 'abandoned';
  const retakeCourse = {
    id: course.id,
    course_code: course.course_code,
    title: course.title,
    status: 'completed' as const,
    is_active: course.is_active,
    attempts_used: completedAttempts,
    max_attempts: maxAttempts,
  };

  let { data: result, error: resultErr } = await getSupabaseAdmin()
    .from('test_results')
    .select('*')
    .eq('session_id', sessionId)
    .maybeSingle();

  let fallbackReview: ReviewSnapshot | null = null;
  if (!result) {
    try {
      const regraded = await gradeSession(sessionId, 'manual');
      if (regraded) {
        fallbackReview = regraded.reviewJson;
        result = {
          id: '',
          session_id: sessionId,
          student_id: regraded.studentId,
          course_id: regraded.courseId,
          score: regraded.score,
          total_questions: regraded.totalQuestions,
          percentage: regraded.percentage,
          passed: regraded.passed,
          time_taken_seconds: regraded.timeTakenSeconds,
          submit_type: regraded.submitType,
          paused_seconds: regraded.pausedSeconds,
          disconnect_count: regraded.disconnectCount,
          graded_at: new Date().toISOString(),
        };
      }
    } catch (err: any) {
      resultErr = err;
    }
  }

  if (resultErr) {
    return (
      <div className="max-w-md mx-auto p-6 text-center">
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          Could not load result
        </h2>
        <p className="text-slate-600 mb-4">{resultErr?.message || 'Unknown error'}</p>
        <a
          href={`/result/${sessionId}`}
          className="inline-block px-4 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700"
        >
          Retry
        </a>
      </div>
    );
  }

  let review: ReviewItem[] | null = null;
  if (showReview) {
    const savedSnapshot = result && isReviewSnapshot(result.review_json)
      ? result.review_json as ReviewSnapshot
      : null;

    if (savedSnapshot) {
      review = toReviewItems(savedSnapshot);
    } else if (fallbackReview) {
      review = toReviewItems(fallbackReview);
    } else {
      // Legacy results have no snapshot; build one from their saved attempt data.
      const { data: questions } = await getSupabaseAdmin()
        .from('questions')
        .select('id, question_type, question_text, option_a, option_b, option_c, option_d, correct_option')
        .eq('course_id', s.course_id)
        .order('created_at');

      const questionOrder = (s.question_order as string[]) ?? [];
      const rawAnswers =
        s.answers && typeof s.answers === 'object' && !Array.isArray(s.answers)
          ? s.answers as Record<string, unknown>
          : {};
      const questionTypes = Object.fromEntries(
        (questions ?? []).map((question) => [
          question.id,
          normalizeQuestionType(question.question_type),
        ]),
      );
      const answers = normalizeStoredAnswers(rawAnswers, questionTypes);
      review = toReviewItems(
        buildReviewSnapshot(questionOrder, questions, answers, rawAnswers),
      );
    }
  }

  const answeredCount = review?.filter((item) => item.answerStatus === 'correct' || item.answerStatus === 'incorrect').length ?? 0;
  const unrecognizedCount = review?.filter((item) => item.answerStatus === 'unrecognized').length ?? 0;
  const unansweredCount = review?.filter((item) => item.answerStatus === 'unanswered').length ?? 0;
  const percentage = result ? Number(result.percentage) : 0;
  const passed = result ? result.passed : false;

  return (
    <div className="max-w-3xl mx-auto p-6">
      <nav className="mb-6">
        <a
          href="/dashboard"
          className="text-sm text-blue-600 hover:underline"
        >
          ← Back to dashboard
        </a>
      </nav>

      {!showResult && (
        <div className="bg-white rounded-lg border border-slate-200 p-8 text-center shadow-sm">
          <h2 className="text-xl font-bold text-slate-900 mb-3">
            Your test has been submitted successfully.
          </h2>
          <p className="text-slate-600">
            Your result has been recorded. Thank you for taking the test.
          </p>
        </div>
      )}

      {!showResult && canRetake && (
        <div className="mt-6 max-w-3xl mx-auto">
          <CourseStartButton
            course={retakeCourse}
            label={`Choose assessment — Attempt ${completedAttempts + 1} of ${maxAttempts}`}
          />
        </div>
      )}

      {showResult && (
        <div className="bg-white rounded-lg border border-slate-200 p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Test Result</h2>
              <p className="text-slate-600">
                {course.course_code} — {course.title}
              </p>
              {s.assessment_title_snapshot && (
                <p className="mt-1 text-sm text-slate-500">
                  {s.assessment_title_snapshot}
                  {s.assessment_type_snapshot ? ` · ${s.assessment_type_snapshot}` : ''}
                  {s.run_mode ? ` · ${s.run_mode === 'exam' ? 'Exam Mode' : s.run_mode === 'test' ? 'Test Mode' : 'Custom Time'}` : ''}
                  {s.selected_level ? ` · Level ${s.selected_level}` : ''}
                  {s.selected_duration_minutes ? ` · ${s.selected_duration_minutes} minutes` : ''}
                  {s.selected_question_count ? ` · ${s.selected_question_count} questions` : ''}
                </p>
              )}
            </div>
            <div className="text-right">
              <div className={`text-3xl font-bold ${
                passed ? 'text-green-700' : 'text-red-700'
              }`}>
                {percentage.toFixed(2)}%
              </div>
              <div className="text-sm text-slate-500">{passed ? 'Passed' : 'Not passed'}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-600 mb-6">
            <div className="p-3 rounded bg-slate-50 border border-slate-200">
              <div className="text-xs font-semibold text-slate-500 uppercase">Score</div>
              <div className="text-lg font-bold">
                {result.score} / {result.total_questions}
              </div>
            </div>
            <div className="p-3 rounded bg-slate-50 border border-slate-200">
              <div className="text-xs font-semibold text-slate-500 uppercase">Submit type</div>
              <div className="text-lg font-bold capitalize">
                {result.submit_type?.replace('_', ' ')}
              </div>
            </div>
            <div className="p-3 rounded bg-slate-50 border border-slate-200">
              <div className="text-xs font-semibold text-slate-500 uppercase">Time taken</div>
              <div className="text-lg font-bold">
                {result.time_taken_seconds != null
                  ? `${Math.floor(result.time_taken_seconds / 60)}m ${result.time_taken_seconds % 60}s`
                  : '—'}
              </div>
            </div>
            {result.paused_seconds != null && result.paused_seconds > 0 && (
              <div className="p-3 rounded bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-slate-500 uppercase">Paused time</div>
                <div className="text-lg font-bold">
                  {Math.floor(result.paused_seconds / 60)}m {result.paused_seconds % 60}s
                </div>
              </div>
            )}
            {result.disconnect_count != null && result.disconnect_count > 0 && (
              <div className="p-3 rounded bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-slate-500 uppercase">Disconnects</div>
                <div className="text-lg font-bold">{result.disconnect_count}</div>
              </div>
            )}
          </div>

          {showResult && canRetake && (
            <div className="mb-6">
              <CourseStartButton
                course={retakeCourse}
                label={`Choose assessment — Attempt ${completedAttempts + 1} of ${maxAttempts}`}
              />
              <p className="mt-2 text-sm text-slate-500 text-center">
                You can start your next attempt now.
              </p>
            </div>
          )}

          {showReview && review && (
            <div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">
                Question-by-question review
              </h3>
              <p className="text-sm text-slate-500 mb-4">
                Answers identified: {answeredCount} / {review.length}
                {unansweredCount > 0 && ` · ${unansweredCount} unanswered`}
                {unrecognizedCount > 0 && ` · ${unrecognizedCount} saved in an older format and need admin review`}
              </p>
              {unrecognizedCount > 0 && (
                <div className="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  Some saved responses use an older format that cannot be matched safely to the question format. The score for this attempt may need administrator review.
                </div>
              )}
              <div className="space-y-4">
                {review.map((item) => (
                  <div
                    key={item.questionNumber}
                    className="border border-slate-200 rounded-lg p-4 bg-white"
                  >
                    <div className="flex justify-between items-start mb-2">
                      <span className="font-semibold text-slate-700">
                        Q{item.questionNumber}
                      </span>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded ${
                          item.answerStatus === 'unanswered' || item.answerStatus === 'unrecognized'
                            ? 'bg-amber-100 text-amber-700'
                            : item.isCorrect
                              ? 'bg-green-100 text-green-700'
                              : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {item.answerStatus === 'unrecognized'
                          ? 'Legacy answer'
                          : item.answerStatus === 'unanswered'
                            ? 'Unanswered'
                            : item.isCorrect
                              ? 'Correct'
                              : 'Incorrect'}
                      </span>
                    </div>
                    <div className="text-slate-800 mb-3">{item.questionText}</div>
                    {item.answerStatus === 'unrecognized' && (
                      <p className="text-xs text-amber-700 mb-3">
                        A saved response exists, but its older format cannot be safely identified.
                      </p>
                    )}
                    {item.questionType === 'german' ? (
                      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
                        <div className="text-slate-700">
                          <span className="font-semibold">Your answer:</span>{' '}
                          {item.studentAnswer || 'No answer'}
                        </div>
                        <div className="mt-2 text-green-800">
                          {item.acceptedAnswers.length > 0 ? (
                            <>
                              <span className="font-semibold">Correct answer:</span>{' '}
                              {item.acceptedAnswers[0]}
                              {item.acceptedAnswers.length > 1 && (
                                <div className="mt-1 text-xs text-slate-600">
                                  Also accepted: {item.acceptedAnswers.slice(1).join(', ')}
                                </div>
                              )}
                            </>
                          ) : (
                            <><span className="font-semibold">Correct answer:</span>{' '}
                              {item.correctAnswer || '—'}</>
                          )}
                        </div>
                        {item.answerStatus !== 'correct' && item.answerStatus !== 'unrecognized' && (
                          <ExplanationButton sessionId={s.id} questionId={item.questionId} />
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                        {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                          const isStudent = item.studentAnswer === letter;
                          const isCorrect = item.correctAnswer === letter;
                          return (
                            <div
                              key={letter}
                              className={`p-2 rounded text-left border ${
                                isCorrect
                                  ? 'bg-green-50 border-green-200 text-green-800'
                                  : isStudent
                                  ? 'bg-red-50 border-red-200 text-red-800'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              <span className="font-mono font-bold mr-1">{letter}</span>{' '}
                              {item.options[letter]}
                              {isCorrect && <span className="ml-2 text-green-600 text-xs">✓ correct</span>}
                              {isStudent && (
                                <span className={`ml-2 text-xs ${isCorrect ? 'text-green-700' : 'text-red-600'}`}>
                                  your answer
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {s.submit_type !== 'abandoned' && (
        <FeedbackForm sessionId={sessionId} />
      )}
    </div>
  );
}
