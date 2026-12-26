import { describe, expect, it } from 'vitest';
import {
  getAcceptedAnswers,
  isGermanAnswerCorrect,
  isQuestionAnswerCorrect,
  normalizeAnswerText,
} from './question-answers';

describe('question answer rules', () => {
  it('keeps the primary answer and all accepted variants', () => {
    expect(getAcceptedAnswers('CPU | Central Processing Unit')).toEqual([
      'CPU',
      'Central Processing Unit',
    ]);
    expect(getAcceptedAnswers('Paris')).toEqual(['Paris']);
    expect(getAcceptedAnswers(null)).toEqual([]);
  });

  it('normalizes case and whitespace without fuzzy matching', () => {
    expect(normalizeAnswerText('  Central   Processing Unit  ')).toBe('central processing unit');
    expect(isGermanAnswerCorrect('cpu', 'CPU | Central Processing Unit')).toBe(true);
    expect(isGermanAnswerCorrect(' Central Processing Unit ', 'CPU | Central Processing Unit')).toBe(true);
    expect(isGermanAnswerCorrect('Central Processing', 'CPU | Central Processing Unit')).toBe(false);
    expect(isGermanAnswerCorrect('', 'CPU')).toBe(false);
  });

  it('preserves the MCQ letter comparison', () => {
    const question = { question_type: 'mcq', correct_option: 'D' };
    expect(isQuestionAnswerCorrect(question, { letter: 'D' })).toBe(true);
    expect(isQuestionAnswerCorrect(question, { letter: 'A' })).toBe(false);
    expect(isQuestionAnswerCorrect(question, { text: 'D' })).toBe(false);
  });
});
