/** Shared question-type and answer-matching rules. Pure and safe for client or server use. */

export type QuestionType = 'mcq' | 'german';

export interface QuestionAnswerRow {
  question_type?: QuestionType | string | null;
  correct_option?: string | null;
}

export interface AnswerValueLike {
  letter?: string | null;
  text?: string | null;
}

/** Legacy rows predate question_type and are MCQs. */
export function normalizeQuestionType(value: unknown): QuestionType {
  return value === 'german' ? 'german' : 'mcq';
}

/**
 * German correct_option stores the primary answer first, followed by optional
 * accepted variants separated by pipes. Empty segments are not answers.
 */
export function getAcceptedAnswers(correctOption: unknown): string[] {
  if (typeof correctOption !== 'string') return [];
  return correctOption
    .split('|')
    .map((answer) => answer.trim())
    .filter((answer) => answer.length > 0);
}

/**
 * Conservative text normalization for grading: ignore surrounding whitespace,
 * letter case, and repeated whitespace. It does not fuzzy-match or AI-grade.
 */
export function normalizeAnswerText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

export function isGermanAnswerCorrect(
  studentAnswer: unknown,
  correctOption: unknown,
): boolean {
  const normalizedStudentAnswer = normalizeAnswerText(studentAnswer);
  if (!normalizedStudentAnswer) return false;
  return getAcceptedAnswers(correctOption).some(
    (acceptedAnswer) => normalizeAnswerText(acceptedAnswer) === normalizedStudentAnswer,
  );
}

/** Grade one stored answer without changing the existing MCQ letter comparison. */
export function isQuestionAnswerCorrect(
  question: QuestionAnswerRow,
  answer: AnswerValueLike | null | undefined,
): boolean {
  if (!answer) return false;
  if (normalizeQuestionType(question.question_type) === 'german') {
    return isGermanAnswerCorrect(answer.text, question.correct_option);
  }
  return Boolean(answer.letter) && answer.letter === question.correct_option;
}
