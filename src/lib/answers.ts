import { normalizeQuestionType, type QuestionType } from './question-answers';

export type OptionLetter = 'A' | 'B' | 'C' | 'D';

/**
 * MCQs retain their original { letter, seq } shape. German questions use
 * { text, seq }; optional properties keep old letter-only callers compatible.
 */
export interface StoredAnswer {
  letter?: OptionLetter;
  text?: string;
  seq: number;
}

export type StoredAnswerValue = string | {
  letter?: unknown;
  text?: unknown;
  seq?: unknown;
} | null | undefined;

const OPTION_LETTERS = new Set<OptionLetter>(['A', 'B', 'C', 'D']);

export type StoredAnswerKind = 'missing' | 'letter' | 'text' | 'unrecognized';

export function classifyStoredAnswer(
  value: unknown,
  questionType?: QuestionType | string | null,
): StoredAnswerKind {
  if (value === null || value === undefined) return 'missing';
  const type = normalizeQuestionType(questionType);
  if (type === 'german') {
    const text = getAnswerText(value, type) ?? getAnswerLetter(value);
    if (text !== null) return 'text';
  }
  return getAnswerLetter(value) ? 'letter' : 'unrecognized';
}

/** Read a choice from either the current { letter, seq } format or legacy flat-letter format. */
export function getAnswerLetter(value: unknown): OptionLetter | null {
  const letter =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'letter' in value
        ? (value as { letter?: unknown }).letter
        : null;

  return typeof letter === 'string' && OPTION_LETTERS.has(letter as OptionLetter)
    ? (letter as OptionLetter)
    : null;
}

/**
 * Read German text from an explicit { text, seq } value. A flat string is also
 * accepted only when the caller supplies the German question type; arbitrary
 * legacy strings remain unrecognized for MCQs and older review data.
 */
export function getAnswerText(
  value: unknown,
  questionType?: QuestionType | string | null,
): string | null {
  if (value && typeof value === 'object' && 'text' in value) {
    const text = (value as { text?: unknown }).text;
    return typeof text === 'string' ? text : null;
  }
  if (
    normalizeQuestionType(questionType) === 'german' &&
    typeof value === 'string'
  ) {
    return value;
  }
  return null;
}

function getSequence(value: unknown): number {
  return value && typeof value === 'object' &&
    typeof (value as { seq?: unknown }).seq === 'number' &&
    Number.isInteger((value as { seq?: unknown }).seq) &&
    ((value as { seq?: number }).seq ?? -1) >= 0
    ? (value as { seq: number }).seq
    : 0;
}

/** Normalize one persisted answer without translating MCQ letters. */
export function normalizeStoredAnswer(
  value: unknown,
  questionType?: QuestionType | string | null,
): StoredAnswer | null {
  const type = normalizeQuestionType(questionType);
  const seq = getSequence(value);

  if (type === 'german') {
    // A German answer is text even when it happens to be a single letter such as
    // "A". An explicitly blank text value stays blank; it must not fall back to
    // an MCQ letter if a malformed object also contains one.
    const text = getAnswerText(value, type);
    if (text !== null) {
      return text.trim().length > 0 ? { text: text.trim(), seq } : null;
    }
    const legacyLetter = getAnswerLetter(value);
    return legacyLetter ? { text: legacyLetter, seq } : null;
  }

  // MCQs retain their original letter-only representation.
  const letter = getAnswerLetter(value);
  return letter ? { letter, seq } : null;
}

/** Normalize a persisted answer map without translating or remapping A-D. */
export function normalizeStoredAnswers(
  value: unknown,
  questionTypes: Record<string, QuestionType | string | null> = {},
): Record<string, StoredAnswer> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const normalized: Record<string, StoredAnswer> = {};
  for (const [questionId, rawAnswer] of Object.entries(value as Record<string, StoredAnswerValue>)) {
    const answer = normalizeStoredAnswer(rawAnswer, questionTypes[questionId]);
    if (answer) normalized[questionId] = answer;
  }
  return normalized;
}
