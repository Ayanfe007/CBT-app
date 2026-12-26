import { describe, expect, it } from 'vitest';
import { questionCreateSchema, questionSchema, questionUpdateSchema } from './question-validation';

const courseId = '00000000-0000-4000-8000-000000000001';

describe('admin question validation', () => {
  it('accepts the approved MCQ and German examples', () => {
    expect(questionCreateSchema.safeParse({
      course_id: courseId,
      question_text: 'What is fish?',
      option_a: 'Meat', option_b: 'Goat', option_c: 'Aquatic animal', option_d: 'Bird',
      correct_option: 'C',
    }).success).toBe(true);
    expect(questionCreateSchema.safeParse({
      course_id: courseId,
      question_type: 'german',
      question_text: 'The brain of the computer is called ______',
      correct_option: 'CPU | Central Processing Unit',
    }).success).toBe(true);
  });

  it('requires a gap and a primary German answer', () => {
    expect(questionSchema.safeParse({
      question_type: 'german',
      question_text: 'The brain is called CPU',
      correct_option: 'CPU',
    }).success).toBe(false);
    expect(questionSchema.safeParse({
      question_type: 'german',
      question_text: 'The brain is called ______',
      correct_option: '|',
    }).success).toBe(false);
  });

  it('keeps MCQ validation strict', () => {
    expect(questionSchema.safeParse({
      question_type: 'mcq',
      question_text: 'What is fish?',
      option_a: 'Meat', option_b: 'Goat', option_c: 'Aquatic animal', option_d: 'Bird',
      correct_option: 'CPU',
    }).success).toBe(false);
  });

  it('allows a partial edit but not an empty update', () => {
    expect(questionUpdateSchema.parse({ question_text: 'Edited ______' })).toEqual({
      question_text: 'Edited ______',
    });
    expect(questionUpdateSchema.safeParse({}).success).toBe(false);
  });
});
