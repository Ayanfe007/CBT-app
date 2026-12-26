import { describe, expect, it } from 'vitest';
import { buildReviewSnapshot, isReviewSnapshot } from './review';

const germanQuestion = {
  id: 'g1',
  question_type: 'german',
  question_text: 'The brain of the computer is called ______',
  option_a: null,
  option_b: null,
  option_c: null,
  option_d: null,
  correct_option: 'CPU | Central Processing Unit',
};

const mcqQuestion = {
  id: 'm1',
  question_type: 'mcq',
  question_text: 'What is 15 - 7?',
  option_a: '5',
  option_b: '6',
  option_c: '7',
  option_d: '8',
  correct_option: 'D',
};

describe('review snapshots', () => {
  it('captures German text, accepted variants, and grading status', () => {
    const snapshot = buildReviewSnapshot(
      ['g1'],
      [germanQuestion],
      { g1: { text: 'central processing unit', seq: 1 } },
      { g1: { text: 'central processing unit', seq: 1 } },
    );

    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toMatchObject({
      question_id: 'g1',
      question_type: 'german',
      student_answer: 'central processing unit',
      correct_answer: 'CPU | Central Processing Unit',
      accepted_answers: ['CPU', 'Central Processing Unit'],
      answer_status: 'correct',
      is_correct: true,
    });
    expect(isReviewSnapshot(snapshot)).toBe(true);
  });

  it('distinguishes an unanswered German gap from an unrecognized legacy value', () => {
    const unanswered = buildReviewSnapshot(['g1'], [germanQuestion], {}, {});
    expect(unanswered[0].answer_status).toBe('unanswered');
    expect(unanswered[0].student_answer).toBeNull();

    const legacy = buildReviewSnapshot(['m1'], [mcqQuestion], {}, { m1: 'old-token' });
    expect(legacy[0].answer_status).toBe('unrecognized');
  });

  it('rejects incomplete saved snapshots instead of rendering them', () => {
    expect(isReviewSnapshot([{ question_id: 'g1' }])).toBe(false);
    expect(isReviewSnapshot(null)).toBe(false);
  });

  it('keeps MCQ options and letter answers in the snapshot', () => {
    const snapshot = buildReviewSnapshot(
      ['m1'],
      [mcqQuestion],
      { m1: { letter: 'D', seq: 2 } },
      { m1: 'D' },
    );
    expect(snapshot[0]).toMatchObject({
      question_type: 'mcq',
      student_answer: 'D',
      correct_answer: 'D',
      answer_status: 'correct',
      options: { A: '5', B: '6', C: '7', D: '8' },
    });
  });
});
