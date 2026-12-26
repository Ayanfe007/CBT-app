import {
  classifyStoredAnswer,
  type StoredAnswer,
} from './answers';
import {
  getAcceptedAnswers,
  isQuestionAnswerCorrect,
  normalizeQuestionType,
  type QuestionType,
} from './question-answers';

export type ReviewAnswerStatus = 'correct' | 'incorrect' | 'unanswered' | 'unrecognized';

export interface ReviewSnapshotItem {
  question_id: string;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  options: { A: string; B: string; C: string; D: string };
  student_answer: string | null;
  correct_answer: string | null;
  accepted_answers: string[];
  answer_status: ReviewAnswerStatus;
  is_correct: boolean;
}

export type ReviewSnapshot = ReviewSnapshotItem[];

export interface ReviewQuestionRow {
  id: string;
  question_type?: QuestionType | string | null;
  question_text?: string | null;
  option_a?: string | null;
  option_b?: string | null;
  option_c?: string | null;
  option_d?: string | null;
  correct_option?: string | null;
}

/**
 * Build the immutable review data saved with a result. Question text, options,
 * answers, and grading status are captured together so later question edits do
 * not rewrite an attempt's review.
 */
export function buildReviewSnapshot(
  questionOrder: string[],
  questions: ReviewQuestionRow[] | null | undefined,
  answers: Record<string, StoredAnswer>,
  rawAnswers: Record<string, unknown> = {},
): ReviewSnapshot {
  const questionsById = new Map((questions ?? []).map((question) => [question.id, question]));

  return questionOrder.flatMap((questionId, index) => {
    const question = questionsById.get(questionId);
    if (!question) return [];

    const questionType = normalizeQuestionType(question.question_type);
    const answer = answers[questionId];
    const rawAnswer = rawAnswers[questionId];
    const rawKind = classifyStoredAnswer(rawAnswer, questionType);
    const isCorrect = isQuestionAnswerCorrect(question, answer);
    const studentAnswer = questionType === 'german'
      ? answer?.text ?? null
      : answer?.letter ?? null;

    let answerStatus: ReviewAnswerStatus;
    if (!answer) {
      answerStatus = rawAnswer != null && rawKind === 'unrecognized'
        ? 'unrecognized'
        : 'unanswered';
    } else {
      answerStatus = isCorrect ? 'correct' : 'incorrect';
    }

    return [{
      question_id: question.id,
      question_number: index + 1,
      question_type: questionType,
      question_text: question.question_text ?? '',
      options: {
        A: question.option_a ?? '',
        B: question.option_b ?? '',
        C: question.option_c ?? '',
        D: question.option_d ?? '',
      },
      student_answer: studentAnswer,
      correct_answer: question.correct_option ?? null,
      accepted_answers: questionType === 'german'
        ? getAcceptedAnswers(question.correct_option)
        : [],
      answer_status: answerStatus,
      is_correct: answerStatus === 'correct',
    }];
  });
}

/** Validate snapshots read from JSONB before using them for a review. */
export function isReviewSnapshot(value: unknown): value is ReviewSnapshot {
  if (!Array.isArray(value)) return false;
  const statuses = new Set(['correct', 'incorrect', 'unanswered', 'unrecognized']);
  return value.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Partial<ReviewSnapshotItem>;
    return typeof candidate.question_id === 'string' &&
      typeof candidate.question_number === 'number' &&
      (candidate.question_type === 'mcq' || candidate.question_type === 'german') &&
      typeof candidate.question_text === 'string' &&
      !!candidate.options && typeof candidate.options === 'object' &&
      (typeof candidate.student_answer === 'string' || candidate.student_answer === null) &&
      (typeof candidate.correct_answer === 'string' || candidate.correct_answer === null) &&
      (['A', 'B', 'C', 'D'] as const).every((letter) =>
        typeof (candidate.options as Record<string, unknown>)[letter] === 'string'
      ) &&
      Array.isArray(candidate.accepted_answers) &&
      candidate.accepted_answers.every((answer) => typeof answer === 'string') &&
      typeof candidate.answer_status === 'string' && statuses.has(candidate.answer_status) &&
      typeof candidate.is_correct === 'boolean';
  });
}
