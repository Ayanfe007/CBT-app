import { describe, it, expect } from 'vitest';
import {
  signupCodeVerifySchema,
  signupCreateSchema,
  signupPasswordSchema,
  startTestSchema,
  studentProfileLoginSchema,
} from './validators';

describe('startTestSchema', () => {
  const validSelection = {
    level: 100,
    courseId: '550e8400-e29b-41d4-a716-446655440000',
    assessmentId: '550e8400-e29b-41d4-a716-446655440001',
    mode: 'test' as const,
    questionCount: 11,
  };

  it('accepts a complete fixed-mode selection', () => {
    expect(startTestSchema.safeParse(validSelection).success).toBe(true);
  });

  it('accepts a custom mode only with a whole-minute duration', () => {
    expect(startTestSchema.safeParse({
      ...validSelection,
      mode: 'custom',
      customDurationMinutes: 25,
    }).success).toBe(true);
    expect(startTestSchema.safeParse({
      ...validSelection,
      mode: 'custom',
      customDurationMinutes: 25.5,
    }).success).toBe(false);
  });

  it('rejects missing assessment selections and malformed IDs', () => {
    expect(startTestSchema.safeParse({ courseId: 'bad' }).success).toBe(false);
    expect(startTestSchema.safeParse({ ...validSelection, assessmentId: 'bad' }).success).toBe(false);
  });

  it('rejects custom mode without a custom time and presets with a custom time', () => {
    expect(startTestSchema.safeParse({ ...validSelection, mode: 'custom' }).success).toBe(false);
    expect(startTestSchema.safeParse({ ...validSelection, customDurationMinutes: 20 }).success).toBe(false);
  });
});

/**
 * Pure: count completed attempts excluding abandoned sessions.
 * Mirrors the attempt-counting logic in /api/test/start.
 */
export function countCompletedAttempts(sessions: Array<{
  submitted_at: string | null;
  submit_type: string | null;
}>): number {
  return sessions.filter(
    (s) => s.submitted_at && s.submit_type !== 'abandoned'
  ).length;
}

describe('countCompletedAttempts (excludes abandoned)', () => {
  it('counts only non-abandoned submitted sessions', () => {
    const sessions = [
      { submitted_at: '2026-01-01', submit_type: 'manual' },
      { submitted_at: '2026-01-02', submit_type: 'auto_timeout' },
      { submitted_at: '2026-01-03', submit_type: 'abandoned' },
      { submitted_at: null, submit_type: null },
    ];
    expect(countCompletedAttempts(sessions)).toBe(2);
  });

  it('returns 0 when all submitted are abandoned', () => {
    const sessions = [
      { submitted_at: '2026-01-01', submit_type: 'abandoned' },
      { submitted_at: '2026-01-02', submit_type: 'abandoned' },
    ];
    expect(countCompletedAttempts(sessions)).toBe(0);
  });

  it('returns 0 when no sessions submitted', () => {
    const sessions = [{ submitted_at: null, submit_type: null }];
    expect(countCompletedAttempts(sessions)).toBe(0);
  });
});

describe('student profile login identifier validation', () => {
  it('accepts a username or email address with a password', () => {
    expect(studentProfileLoginSchema.safeParse({ username: 'student7', password: 'password' }).success).toBe(true);
    expect(studentProfileLoginSchema.safeParse({ username: 'Student@Example.com', password: 'password' }).success).toBe(true);
  });

  it('rejects malformed usernames and email-like identifiers', () => {
    expect(studentProfileLoginSchema.safeParse({ username: 'two words', password: 'password' }).success).toBe(false);
    expect(studentProfileLoginSchema.safeParse({ username: 'not-an-email@', password: 'password' }).success).toBe(false);
  });
});

describe('signup validation', () => {
  const details = {
    email: 'student@example.com',
    username: 'student7',
    fullName: 'Student Example',
  };

  it('accepts a six-digit code while preserving leading zeroes', () => {
    const result = signupCodeVerifySchema.safeParse({ ...details, code: '004219' });
    expect(result.success).toBe(true);
  });

  it('rejects a code that is not exactly six digits', () => {
    expect(signupCodeVerifySchema.safeParse({ ...details, code: '04219' }).success).toBe(false);
  });

  it('accepts an eight-character password with upper, lower, and numeric characters', () => {
    expect(signupPasswordSchema.safeParse('Abcdefg1').success).toBe(true);
  });

  it.each(['Abcde1', 'abcdefg1', 'ABCDEFG1', 'Abcdefgh'])('rejects a password missing a required rule: %s', (password) => {
    expect(signupPasswordSchema.safeParse(password).success).toBe(false);
  });

  it('requires the confirmation to match the password', () => {
    const result = signupCreateSchema.safeParse({
      ...details,
      password: 'Abcdefg1',
      confirmPassword: 'Abcdefg2',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'confirmPassword')).toBe(true);
    }
  });

  it('accepts matching passwords that satisfy every rule', () => {
    expect(signupCreateSchema.safeParse({
      ...details,
      password: 'Abcdefg1',
      confirmPassword: 'Abcdefg1',
    }).success).toBe(true);
  });
});
