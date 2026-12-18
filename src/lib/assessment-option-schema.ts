import { z } from 'zod';
import { getCustomDurationBounds } from './assessment-rules';

const dateTimeOrNull = z.preprocess(
  (value) => value === '' || value == null ? null : value,
  z.string().datetime({ offset: true }).nullable(),
);

export const assessmentOptionSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().trim().min(1).max(160),
  assessment_type: z.enum(['test', 'exam']),
  is_active: z.boolean().default(true),
  available_from: dateTimeOrNull,
  available_until: dateTimeOrNull,
  allow_exam_mode: z.boolean().default(true),
  allow_test_mode: z.boolean().default(true),
  allow_custom_time: z.boolean().default(true),
  exam_mode_duration_minutes: z.coerce.number().int().positive(),
  test_mode_duration_minutes: z.coerce.number().int().positive(),
  exam_mode_question_count: z.coerce.number().int().positive(),
  test_mode_question_count: z.coerce.number().int().positive(),
  max_duration_minutes: z.coerce.number().int().positive(),
  min_custom_duration_minutes: z.coerce.number().int().positive().default(1),
  minimum_questions: z.coerce.number().int().nonnegative().default(0),
  maximum_questions: z.preprocess(
    (value) => value === '' || value == null ? null : Number(value),
    z.number().int().positive().nullable(),
  ).default(null),
}).superRefine((input, ctx) => {
  if (
    input.exam_mode_duration_minutes > input.max_duration_minutes ||
    input.test_mode_duration_minutes > input.max_duration_minutes
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['max_duration_minutes'],
      message: 'The maximum duration must be at least as large as each enabled preset duration.',
    });
  }

  for (const [field, count] of [
    ['exam_mode_question_count', input.exam_mode_question_count],
    ['test_mode_question_count', input.test_mode_question_count],
  ] as const) {
    if (count <= input.minimum_questions) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: 'Preset question count must be greater than the exclusive minimum.',
      });
    }
    if (input.maximum_questions != null && count > input.maximum_questions) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: 'Preset question count cannot exceed the assessment maximum.',
      });
    }
  }

  if (input.maximum_questions != null && input.maximum_questions <= input.minimum_questions) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['maximum_questions'],
      message: 'Maximum questions must be greater than the exclusive minimum.',
    });
  }
  if (!input.allow_exam_mode && !input.allow_test_mode && !input.allow_custom_time) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['allow_test_mode'],
      message: 'Enable at least one run mode.',
    });
  }
  if (input.allow_custom_time && !getCustomDurationBounds(
    input.max_duration_minutes,
    input.min_custom_duration_minutes,
  )) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['min_custom_duration_minutes'],
      message: 'Custom Time needs at least five minutes of margin below the maximum duration.',
    });
  }
  if (
    input.available_from && input.available_until &&
    new Date(input.available_until).getTime() <= new Date(input.available_from).getTime()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['available_until'],
      message: 'Availability end must be after the start.',
    });
  }
});

export type AssessmentOptionInput = z.infer<typeof assessmentOptionSchema>;
