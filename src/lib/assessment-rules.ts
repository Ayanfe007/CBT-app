export type AssessmentRunMode = 'exam' | 'test' | 'custom';

export interface CustomDurationBounds {
  minMinutes: number;
  maxMinutes: number;
}

export interface QuestionCountBounds {
  minExclusive: number;
  maxInclusive: number;
}

/**
 * Derives an academic level from the numeric course-code token.
 * Accepts codes such as "CHM 101" and "CHM101"; ambiguous/missing codes
 * are rejected rather than silently assigned to the wrong level.
 */
export function getAcademicLevelFromCourseCode(courseCode: string): number | null {
  const normalized = courseCode.trim().toUpperCase();
  if (!normalized) return null;

  const matches = normalized.match(/\d+/g) ?? [];
  if (matches.length !== 1 || !/^\d{3,4}$/.test(matches[0])) return null;

  const courseNumber = Number(matches[0]);
  if (!Number.isSafeInteger(courseNumber) || courseNumber < 100) return null;
  return Math.floor(courseNumber / 100) * 100;
}

/**
 * Custom time must end at least five whole minutes below the admin maximum.
 * Returns null when no valid custom duration is possible.
 */
export function getCustomDurationBounds(
  maxDurationMinutes: number,
  minDurationMinutes = 1,
): CustomDurationBounds | null {
  if (
    !Number.isInteger(maxDurationMinutes) ||
    !Number.isInteger(minDurationMinutes) ||
    minDurationMinutes < 1
  ) {
    return null;
  }

  const maxMinutes = maxDurationMinutes - 5;
  if (maxMinutes < minDurationMinutes) return null;
  return { minMinutes: minDurationMinutes, maxMinutes };
}

export function isValidCustomDuration(
  requestedMinutes: number,
  maxDurationMinutes: number,
  minDurationMinutes = 1,
): boolean {
  const bounds = getCustomDurationBounds(maxDurationMinutes, minDurationMinutes);
  return Boolean(
    bounds &&
      Number.isInteger(requestedMinutes) &&
      requestedMinutes >= bounds.minMinutes &&
      requestedMinutes <= bounds.maxMinutes,
  );
}

export function getQuestionCountBounds(
  minimumQuestions: number,
  poolCount: number,
  configuredMaximum: number | null | undefined,
  courseMaximum: number | null | undefined,
): QuestionCountBounds | null {
  if (
    !Number.isInteger(minimumQuestions) || minimumQuestions < 0 ||
    !Number.isInteger(poolCount) || poolCount < 0
  ) {
    return null;
  }

  const configuredCaps = [configuredMaximum, courseMaximum]
    .filter((value): value is number => value != null && Number.isInteger(value) && value > 0);
  const maxInclusive = Math.min(poolCount, ...configuredCaps);
  if (maxInclusive <= minimumQuestions) return null;
  return { minExclusive: minimumQuestions, maxInclusive };
}

export function isValidQuestionCount(
  requestedCount: number,
  bounds: QuestionCountBounds | null,
): boolean {
  return Boolean(
    bounds &&
      Number.isInteger(requestedCount) &&
      requestedCount > bounds.minExclusive &&
      requestedCount <= bounds.maxInclusive,
  );
}

/**
 * Preset Exam/Test modes must use the administrator's exact count. Custom Time
 * may use any whole count inside the same validated bounds.
 */
export function resolveQuestionCountForMode(
  mode: AssessmentRunMode,
  requestedCount: number,
  configuredPresetCount: number | null | undefined,
  bounds: QuestionCountBounds | null,
): number | null {
  if (mode === 'custom') {
    return isValidQuestionCount(requestedCount, bounds) ? requestedCount : null;
  }
  if (
    typeof configuredPresetCount !== 'number' ||
    !Number.isInteger(configuredPresetCount) ||
    requestedCount !== configuredPresetCount ||
    !isValidQuestionCount(configuredPresetCount, bounds)
  ) {
    return null;
  }
  return configuredPresetCount;
}

export function isAssessmentAvailable(
  input: { is_active: boolean; available_from?: string | null; available_until?: string | null },
  now = new Date(),
): boolean {
  if (!input.is_active) return false;
  const nowMs = now.getTime();
  if (input.available_from) {
    const from = new Date(input.available_from).getTime();
    if (!Number.isFinite(from) || nowMs < from) return false;
  }
  if (input.available_until) {
    const until = new Date(input.available_until).getTime();
    if (!Number.isFinite(until) || nowMs >= until) return false;
  }
  return true;
}
