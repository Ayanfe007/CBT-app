/**
 * Pure text parser: messy pasted questions -> structured questions.
 *
 * Supported question types:
 *   - MCQ (multiple choice):
 *       "1. What is fish? a. Meat b. Goat c. Aquatic animal d. Bird [Ans: C]"
 *     Options may be on the same line or on separate lines; the correct answer
 *     is a letter A-D.
 *   - German (fill-in-the-gap):
 *       "2. The brain of the computer is called ______ [Ans: CPU | Central Processing Unit]"
 *     The question contains a gap marker (two or more underscores). The answer
 *     tag contains the primary answer followed by optional accepted variants,
 *     separated by pipes.
 *
 * Question numbering ("1.", "1)", "Q1.", "Q1:") is optional and stripped.
 *
 * Returns one entry per question block. Valid questions are shaped as
 * ParsedQuestion; invalid ones are ParseError with the original text and a
 * readable reason. Never throws.
 */

import { getAcceptedAnswers, type QuestionType } from './question-answers';

export { getAcceptedAnswers } from './question-answers';
export type { QuestionType } from './question-answers';

export interface ParsedQuestion {
  question_type: QuestionType;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  /**
   * For MCQ: the correct option letter (A-D). For German: the complete
   * pipe-delimited answer specification, with the primary answer first.
   */
  correct_option: string;
}

export interface ParseError {
  originalText: string;
  reason: string;
}

export type ParseResult = ParsedQuestion | ParseError;

export function isParsedQuestion(
  r: ParseResult,
): r is ParsedQuestion {
  return (r as ParsedQuestion).question_text !== undefined
    && (r as ParsedQuestion).question_type !== undefined;
}

/** Bracketed tag capturing the full inner content: [Ans: C] or [Ans: CPU | ...]. */
const BRACKET_ANSWER_TAG = /\[\s*Ans\s*:\s*([^\[\]]*?)\s*\]/i;

/** Plain MCQ answer tags (letter only): Ans: A, Answer: B, (Answer - C), Correct: D. */
const PLAIN_ANSWER_TAGS: RegExp[] = [
  /\bAns\s*:\s*([A-Da-d])\b/i,
  /\bAnswer\s*:\s*([A-Da-d])\b/i,
  /\(\s*Answer\s*[-:]\s*([A-Da-d])\s*\)/i,
  /\bCorrect\s*:\s*([A-Da-d])\b/i,
];

/** A gap marker in a German (fill-in-the-gap) question. */
const GERMAN_BLANK = /_{2,}/;

/** Matches a question prefix followed by text, so a bare numeric continuation like "975)" is not a new question. */
const QUESTION_START = /^\s*(?:\d+[\.\)]|Q\d+[\.:])\s*(?=\S)/;

/** Matches an option at the start of a line: a. a) (a) A: */
const SEPARATE_OPTION = /^\s*(?:([a-dA-D])[\.\):]|\(([a-dA-D])\))\s*(.*)$/i;

/**
 * Splits raw text into question blocks. A new block begins whenever a line
 * matches QUESTION_START.
 */
function splitIntoBlocks(raw: string): string[] {
  const lines = raw.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (QUESTION_START.test(line)) {
      if (current.length) blocks.push(current.join('\n'));
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current.join('\n'));
  return blocks;
}

function extractAnswerTag(text: string): {
  textWithoutTag: string;
  raw: string | null;
} {
  const bracket = text.match(BRACKET_ANSWER_TAG);
  if (bracket) {
    return {
      textWithoutTag: text.replace(BRACKET_ANSWER_TAG, ' ').trim(),
      raw: bracket[1].trim(),
    };
  }
  for (const re of PLAIN_ANSWER_TAGS) {
    const m = text.match(re);
    if (m) {
      return {
        textWithoutTag: text.replace(re, ' ').trim(),
        raw: m[1].toUpperCase(),
      };
    }
  }
  return { textWithoutTag: text, raw: null };
}

function parseSeparateLineOptions(
  lines: string[],
): { questionLines: string[]; options: Record<string, string> } | null {
  const options: Record<string, string> = {};
  const questionLines: string[] = [];
  let firstOptionIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(SEPARATE_OPTION);
    if (m) {
      const letter = (m[1] || m[2]!).toUpperCase() as 'A' | 'B' | 'C' | 'D';
      const content = (m[3] ?? '').trim();
      if (firstOptionIdx === -1) firstOptionIdx = i;
      options[letter] = content;
    } else if (firstOptionIdx === -1) {
      questionLines.push(lines[i]);
    } else if (firstOptionIdx !== -1) {
      const lastLetter = Object.keys(options).pop();
      if (lastLetter) {
        options[lastLetter] += ' ' + lines[i].trim();
      }
    }
  }

  const letters = Object.keys(options);
  if (
    letters.length >= 4 &&
    ['A', 'B', 'C', 'D'].every((l) => options[l] !== undefined && options[l]!.length > 0)
  ) {
    return { questionLines, options };
  }
  return null;
}

function parseInlineOptions(text: string): {
  question: string;
  options: Record<string, string>;
} | null {
  const markers: { idx: number; letter: string; end: number }[] = [];
  const re = /([a-dA-D])[\.\):]|\(([a-dA-D])\)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const letter = (m[1] || m[2]!).toUpperCase() as 'A' | 'B' | 'C' | 'D';
    markers.push({ idx: m.index, letter, end: m.index + m[0].length });
  }

  if (markers.length < 4) return null;
  const letters = new Set(markers.map((x) => x.letter));
  if (!['A', 'B', 'C', 'D'].every((l) => letters.has(l))) return null;

  const ordered: { idx: number; letter: string; end: number }[] = [];
  const seen = new Set<string>();
  for (const mr of markers) {
    if (!seen.has(mr.letter)) {
      seen.add(mr.letter);
      ordered.push(mr);
    }
  }
  ordered.sort((a, b) => a.idx - b.idx);

  const options: Record<string, string> = {};
  for (let i = 0; i < ordered.length; i++) {
    const start = ordered[i].end;
    const end = ordered[i + 1]?.idx ?? text.length;
    let content = text.slice(start, end).trim();
    content = content.replace(/\s*\[?\s*Ans\s*:\s*[A-D]\s*\]?\s*$/i, '').trim();
    options[ordered[i].letter] = content;
  }

  if (
    !['A', 'B', 'C', 'D'].every((l) => options[l] !== undefined && options[l]!.length > 0)
  ) {
    return null;
  }

  return { question: text.slice(0, ordered[0].idx).trim(), options };
}

function parseGermanBlock(
  originalText: string,
  questionText: string,
  raw: string | null,
): ParseResult {
  if (raw === null) {
    return {
      originalText,
      reason: 'missing answer tag (e.g. [Ans: answer | accepted variant])',
    };
  }
  const acceptedAnswers = getAcceptedAnswers(raw);
  if (acceptedAnswers.length === 0) {
    return {
      originalText,
      reason: 'missing answer in [Ans: ...] (e.g. [Ans: answer | accepted variant])',
    };
  }

  // Keep the complete specification so the primary answer and accepted
  // variants survive the save round trip in the existing text column.
  return {
    question_type: 'german',
    question_text: questionText,
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: acceptedAnswers.join(' | '),
  };
}

function isMcqAnswer(raw: string | null): raw is string {
  return raw !== null && /^[A-D]$/i.test(raw);
}

export function parseBlock(block: string): ParseResult {
  const originalText = block.trim();
  let text = originalText;

  // 1. Extract answer tag.
  const { textWithoutTag, raw } = extractAnswerTag(text);
  text = textWithoutTag;

  // 2. Strip question-number prefix from the first line.
  const lines = text.split(/\r?\n/);
  lines[0] = lines[0].replace(QUESTION_START, '');
  text = lines.join('\n');

  // 3. German (fill-in-the-gap): a gap marker in the question text.
  if (GERMAN_BLANK.test(text)) {
    return parseGermanBlock(originalText, text, raw);
  }

  const correctOption = raw?.toUpperCase() ?? null;

  // 4. MCQ: try separate-line options first.
  const separate = parseSeparateLineOptions(text.split(/\r?\n/));
  if (separate && isMcqAnswer(correctOption)) {
    return {
      question_type: 'mcq',
      question_text: separate.questionLines.join(' ').trim(),
      option_a: separate.options.A!,
      option_b: separate.options.B!,
      option_c: separate.options.C!,
      option_d: separate.options.D!,
      correct_option: correctOption,
    };
  }

  // 5. MCQ: try inline options.
  const inline = parseInlineOptions(text);
  if (inline && isMcqAnswer(correctOption)) {
    return {
      question_type: 'mcq',
      question_text: inline.question,
      option_a: inline.options.A!,
      option_b: inline.options.B!,
      option_c: inline.options.C!,
      option_d: inline.options.D!,
      correct_option: correctOption,
    };
  }

  // 6. Validation errors (readable, never throw).
  const reasons: string[] = [];
  if (!raw) {
    reasons.push('missing answer tag (e.g. [Ans: A], Ans: A, Answer: B, Correct: D)');
  } else if (!isMcqAnswer(raw)) {
    reasons.push('MCQ answer must be a letter A-D');
  }
  const markerRe = /([a-dA-D])[\.\):]|\(([a-dA-D])\)/gi;
  const foundLetters = new Set<string>();
  let mm: RegExpExecArray | null;
  while ((mm = markerRe.exec(text)) !== null) {
    foundLetters.add((mm[1] || mm[2]!).toUpperCase());
  }
  if (foundLetters.size < 4) {
    reasons.push(`missing options (found ${foundLetters.size} of A-D; need all four)`);
  }
  if (reasons.length === 0) {
    reasons.push('could not parse question (expected options A-D and an answer tag)');
  }
  return { originalText, reason: reasons.join('; ') };
}

export function parseQuestions(raw: string): ParseResult[] {
  if (!raw || !raw.trim()) return [];
  return splitIntoBlocks(raw).map(parseBlock);
}
