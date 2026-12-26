import { z } from 'zod';
import { getAcceptedAnswers } from './question-answers';

export const GERMAN_BLANK = /_{2,}/;

const optionSchema = z
  .string()
  .trim()
  .max(5_000)
  .optional()
  .nullable();

const questionBase = z.object({
  question_type: z.enum(['mcq', 'german']).default('mcq'),
  question_text: z.string().trim().min(1).max(20_000),
  option_a: optionSchema,
  option_b: optionSchema,
  option_c: optionSchema,
  option_d: optionSchema,
  correct_option: z.string().trim().min(1).max(5_000),
});

function validateQuestionRules(
  question: z.infer<typeof questionBase>,
  ctx: z.RefinementCtx,
) {
  if (question.question_type === 'mcq') {
    for (const field of ['option_a', 'option_b', 'option_c', 'option_d'] as const) {
      if (!question[field] || question[field]!.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: 'MCQ questions need all four options A-D.',
        });
      }
    }
    if (!['A', 'B', 'C', 'D'].includes(question.correct_option)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correct_option'],
        message: 'MCQ correct_option must be a letter A-D.',
      });
    }
    return;
  }

  if (!GERMAN_BLANK.test(question.question_text)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['question_text'],
      message: 'German questions need a gap marker (e.g. ______).',
    });
  }
  if (getAcceptedAnswers(question.correct_option).length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['correct_option'],
      message: 'German questions need a primary answer.',
    });
  }
}

/** A question without its course foreign key, used by bulk question batches. */
export const questionSchema = questionBase.superRefine(validateQuestionRules);

/** A complete question write, including its course. */
export const questionCreateSchema = questionBase
  .extend({ course_id: z.string().uuid() })
  .superRefine(validateQuestionRules);

/** Edit fields are merged with the existing row before full validation. */
export const questionUpdateSchema = questionBase.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Provide at least one question field to update.' },
);
