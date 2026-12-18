import { describe, expect, it } from 'vitest';
import {
  getAcademicLevelFromCourseCode,
  getCustomDurationBounds,
  getQuestionCountBounds,
  isAssessmentAvailable,
  isValidCustomDuration,
  isValidQuestionCount,
  resolveQuestionCountForMode,
} from './assessment-rules';

describe('getAcademicLevelFromCourseCode', () => {
  it.each([
    ['CHM 101', 100],
    ['chm101', 100],
    ['MTH 201', 200],
    ['BIO 305', 300],
    ['PHY 499', 400],
    ['CSC 1001', 1000],
  ])('maps %s to level %s', (code, level) => {
    expect(getAcademicLevelFromCourseCode(code)).toBe(level);
  });

  it.each(['', 'CHM', 'CHM 99', 'CHM 101 2', 'CHM 10000'])('rejects malformed code %s', (code) => {
    expect(getAcademicLevelFromCourseCode(code)).toBeNull();
  });
});

describe('custom time rules', () => {
  it('caps custom duration five minutes below the maximum', () => {
    expect(getCustomDurationBounds(60)).toEqual({ minMinutes: 1, maxMinutes: 55 });
    expect(isValidCustomDuration(55, 60)).toBe(true);
    expect(isValidCustomDuration(56, 60)).toBe(false);
  });

  it('rejects custom time when there is no five-minute safety margin', () => {
    expect(getCustomDurationBounds(5)).toBeNull();
    expect(isValidCustomDuration(1, 5)).toBe(false);
  });

  it('enforces the configured custom minimum and whole minutes', () => {
    expect(isValidCustomDuration(3, 20, 3)).toBe(true);
    expect(isValidCustomDuration(2, 20, 3)).toBe(false);
    expect(isValidCustomDuration(3.5, 20, 3)).toBe(false);
  });
});

describe('question count rules', () => {
  const bounds = getQuestionCountBounds(10, 30, 25, null);

  it('sets the exclusive admin minimum and inclusive available maximum', () => {
    expect(bounds).toEqual({ minExclusive: 10, maxInclusive: 25 });
    expect(isValidQuestionCount(10, bounds)).toBe(false);
    expect(isValidQuestionCount(11, bounds)).toBe(true);
    expect(isValidQuestionCount(25, bounds)).toBe(true);
    expect(isValidQuestionCount(26, bounds)).toBe(false);
  });

  it('uses the smallest available cap across pool, assessment, and course', () => {
    expect(getQuestionCountBounds(2, 50, 20, 12)).toEqual({
      minExclusive: 2,
      maxInclusive: 12,
    });
  });

  it('returns no valid range when the pool cannot exceed the minimum', () => {
    expect(getQuestionCountBounds(10, 10, null, null)).toBeNull();
  });
});

describe('mode-specific question counts', () => {
  const bounds = getQuestionCountBounds(0, 40, 30, 40);

  it('locks Exam/Test modes to their exact admin-configured counts', () => {
    expect(resolveQuestionCountForMode('exam', 30, 30, bounds)).toBe(30);
    expect(resolveQuestionCountForMode('test', 20, 20, bounds)).toBe(20);
    expect(resolveQuestionCountForMode('test', 19, 20, bounds)).toBeNull();
    expect(resolveQuestionCountForMode('exam', 31, 31, bounds)).toBeNull();
  });

  it('lets Custom Time choose any valid count without a preset count', () => {
    expect(resolveQuestionCountForMode('custom', 17, null, bounds)).toBe(17);
    expect(resolveQuestionCountForMode('custom', 0, null, bounds)).toBeNull();
    expect(resolveQuestionCountForMode('custom', 31, null, bounds)).toBeNull();
  });
});

describe('assessment availability window', () => {
  const now = new Date('2026-05-01T12:00:00.000Z');

  it('accepts an active assessment inside its configured window', () => {
    expect(isAssessmentAvailable({
      is_active: true,
      available_from: '2026-05-01T11:00:00.000Z',
      available_until: '2026-05-01T13:00:00.000Z',
    }, now)).toBe(true);
  });

  it('rejects inactive, not-yet-open, expired, or malformed windows', () => {
    expect(isAssessmentAvailable({ is_active: false }, now)).toBe(false);
    expect(isAssessmentAvailable({ is_active: true, available_from: '2026-05-01T13:00:00Z' }, now)).toBe(false);
    expect(isAssessmentAvailable({ is_active: true, available_until: '2026-05-01T12:00:00Z' }, now)).toBe(false);
    expect(isAssessmentAvailable({ is_active: true, available_from: 'invalid' }, now)).toBe(false);
  });
});
