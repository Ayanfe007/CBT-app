import { describe, expect, it } from 'vitest';
import { classifyStoredAnswer, getAnswerLetter, normalizeStoredAnswer, normalizeStoredAnswers } from './answers';

describe('stored answer compatibility', () => {
  it('reads a legacy flat letter value', () => {
    expect(getAnswerLetter('A')).toBe('A');
  });

  it('reads the current letter-and-sequence value', () => {
    expect(getAnswerLetter({ letter: 'D', seq: 7 })).toBe('D');
  });

  it('does not turn missing or invalid values into an answer', () => {
    expect(getAnswerLetter(null)).toBeNull();
    expect(getAnswerLetter({ seq: 3 })).toBeNull();
    expect(getAnswerLetter('E')).toBeNull();
  });

  it('distinguishes no response from an unrecognized legacy value', () => {
    expect(classifyStoredAnswer(undefined)).toBe('missing');
    expect(classifyStoredAnswer('B')).toBe('letter');
    expect(classifyStoredAnswer('legacy-option-token')).toBe('unrecognized');
  });

  it('normalizes mixed legacy and current values without changing letters', () => {
    expect(normalizeStoredAnswers({
      q1: 'A',
      q2: { letter: 'C', seq: 9 },
      q3: { letter: 'invalid', seq: 10 },
      q4: null,
    })).toEqual({
      q1: { letter: 'A', seq: 0 },
      q2: { letter: 'C', seq: 9 },
    });
  });

  it('reads explicit German text answers without changing MCQ compatibility', () => {
    expect(normalizeStoredAnswers({
      g1: { text: ' CPU ', seq: 4 },
      g2: 'Central Processing Unit',
      m1: 'D',
    }, { g1: 'german', g2: 'german', m1: 'mcq' })).toEqual({
      g1: { text: 'CPU', seq: 4 },
      g2: { text: 'Central Processing Unit', seq: 0 },
      m1: { letter: 'D', seq: 0 },
    });
    expect(classifyStoredAnswer({ text: 'CPU', seq: 4 }, 'german')).toBe('text');
    expect(classifyStoredAnswer('legacy-option-token')).toBe('unrecognized');
    expect(normalizeStoredAnswer({ text: 'D', seq: 1 }, 'mcq')).toBeNull();
    expect(normalizeStoredAnswer({ letter: 'A', seq: 2 }, 'german')).toEqual({ text: 'A', seq: 2 });
    expect(normalizeStoredAnswer({ text: '', letter: 'A', seq: 3 }, 'german')).toBeNull();
  });
});
