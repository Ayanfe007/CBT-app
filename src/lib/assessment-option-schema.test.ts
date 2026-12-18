import { describe, expect, it } from 'vitest';
import { assessmentOptionSchema } from './assessment-option-schema';

const validOption = {
  course_id: '550e8400-e29b-41d4-a716-446655440000',
  title: 'Mid-semester Test',
  assessment_type: 'test',
  is_active: true,
  available_from: null,
  available_until: null,
  allow_exam_mode: true,
  allow_test_mode: true,
  allow_custom_time: true,
  exam_mode_duration_minutes: 60,
  test_mode_duration_minutes: 30,
  exam_mode_question_count: 20,
  test_mode_question_count: 15,
  max_duration_minutes: 60,
  min_custom_duration_minutes: 1,
  minimum_questions: 10,
  maximum_questions: 25,
};

describe('assessmentOptionSchema', () => {
  it('accepts a valid assessment option and normalizes title whitespace', () => {
    const result = assessmentOptionSchema.safeParse({ ...validOption, title: '  Mid-semester Test  ' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.title).toBe('Mid-semester Test');
  });

  it('requires preset durations not to exceed the admin maximum', () => {
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      max_duration_minutes: 45,
    }).success).toBe(false);
  });

  it('requires the optional question cap to exceed the exclusive minimum', () => {
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      maximum_questions: 10,
    }).success).toBe(false);
  });

  it('requires fixed preset counts to exceed the minimum and stay within the configured maximum', () => {
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      exam_mode_question_count: 10,
    }).success).toBe(false);
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      test_mode_question_count: 26,
    }).success).toBe(false);
  });

  it('requires a valid custom-time range when custom mode is enabled', () => {
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      max_duration_minutes: 5,
      exam_mode_duration_minutes: 5,
      test_mode_duration_minutes: 5,
    }).success).toBe(false);
  });

  it('accepts empty availability windows as null and rejects an inverted range', () => {
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      available_from: '',
      available_until: '',
    }).success).toBe(true);
    expect(assessmentOptionSchema.safeParse({
      ...validOption,
      available_from: '2026-05-02T00:00:00Z',
      available_until: '2026-05-01T00:00:00Z',
    }).success).toBe(false);
  });
});
