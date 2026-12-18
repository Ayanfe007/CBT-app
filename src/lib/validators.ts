import { z } from 'zod';

/**
 * Shared validation schemas for student login and creation.
 * Imported by both the client form (for client-side hints) and server route.
 */

export const loginIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Login ID must be at least 3 characters')
  .max(30, 'Login ID must be at most 30 characters')
  .regex(/^\S+$/, 'Login ID cannot contain spaces');

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'PIN must be exactly 6 digits');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email address is too long');

// Password reset and legacy-account completion keep their existing 12-character policy.
export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters');

export const signupPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[A-Z]/, 'Add at least one uppercase letter.')
  .regex(/[a-z]/, 'Add at least one lowercase letter.')
  .regex(/[0-9]/, 'Add at least one number.');

export const signupRequestSchema = z.object({
  email: emailSchema,
  username: loginIdSchema,
  fullName: z.string().trim().min(2).max(120),
});

export const signupCodeVerifySchema = signupRequestSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Enter the six-digit verification code.'),
});

export const signupCreateSchema = signupRequestSchema.extend({
  password: signupPasswordSchema,
  confirmPassword: z.string().max(128, 'Confirmation must be at most 128 characters.'),
}).refine((input) => input.password === input.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
});

export const legacyCompletionRequestSchema = z.object({
  username: loginIdSchema,
  pin: pinSchema,
  email: emailSchema,
});

export const otpPasswordResetSchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, 'Code must be exactly six digits'),
  password: passwordSchema,
});

export const studentLoginSchema = z.object({
  loginId: loginIdSchema,
  pin: pinSchema,
});

export const profileLoginSchema = z.object({
  username: loginIdSchema,
  password: z.string().min(1).max(128),
});

export const loginIdentifierSchema = z.string().trim().toLowerCase().min(3).max(254).superRefine((value, ctx) => {
  const parsed = value.includes('@') ? emailSchema.safeParse(value) : loginIdSchema.safeParse(value);
  if (!parsed.success) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid username or email address.' });
  }
});

export const studentProfileLoginSchema = z.object({
  username: loginIdentifierSchema,
  password: z.string().min(1).max(128),
});

export type StudentLoginInput = z.infer<typeof studentLoginSchema>;
export type ProfileLoginInput = z.infer<typeof profileLoginSchema>;
export type StudentProfileLoginInput = z.infer<typeof studentProfileLoginSchema>;

/** Shared strict schema for a selected assessment attempt. */
export const startTestSchema = z.object({
  level: z.number().int().positive(),
  courseId: z.string().uuid('Invalid course ID'),
  assessmentId: z.string().uuid('Invalid assessment ID'),
  mode: z.enum(['exam', 'test', 'custom']),
  customDurationMinutes: z.number().int().positive().optional(),
  questionCount: z.number().int().positive(),
}).superRefine((input, ctx) => {
  if (input.mode === 'custom' && input.customDurationMinutes == null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['customDurationMinutes'], message: 'Choose a custom duration.' });
  }
  if (input.mode !== 'custom' && input.customDurationMinutes != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['customDurationMinutes'], message: 'Custom duration is only valid in Custom Time mode.' });
  }
});

export const testFeedbackSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID'),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  comment: z.string().trim().max(2000).optional(),
}).refine(
  (input) => input.rating != null || Boolean(input.comment),
  'Give a rating or enter a comment.'
);

export type StartTestInput = z.infer<typeof startTestSchema>;
export type TestFeedbackInput = z.infer<typeof testFeedbackSchema>;
