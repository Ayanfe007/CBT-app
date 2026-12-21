import { getAcademicLevelFromCourseCode } from '@/lib/assessment-rules';

export interface CoursePlanCourse {
  id: string;
  course_code: string;
  is_active: boolean | null;
}

export function isValidCoursePlanLevel(level: unknown): level is number {
  return Number.isInteger(level) && (level as number) >= 100 && (level as number) <= 9900 && (level as number) % 100 === 0;
}

/**
 * Validates a full planned-course selection against the student's chosen level.
 * Course assignment is intentionally not considered: any active course at the
 * selected level may be included.
 */
export function arePlannedCoursesValid(
  level: number,
  courseIds: string[],
  courses: CoursePlanCourse[],
): boolean {
  if (!isValidCoursePlanLevel(level) || courseIds.length > 100) return false;
  if (new Set(courseIds).size !== courseIds.length) return false;

  const coursesById = new Map(courses.map((course) => [course.id, course]));
  return courseIds.every((courseId) => {
    const course = coursesById.get(courseId);
    return Boolean(
      course &&
      course.is_active === true &&
      getAcademicLevelFromCourseCode(course.course_code) === level,
    );
  });
}

/** Remove stale, inactive, or wrong-level IDs before displaying a saved plan. */
export function filterPlannedCourseIds(
  level: number,
  courseIds: string[],
  courses: CoursePlanCourse[],
): string[] {
  if (!isValidCoursePlanLevel(level)) return [];
  const activeIdsForLevel = new Set(
    courses
      .filter((course) => course.is_active === true && getAcademicLevelFromCourseCode(course.course_code) === level)
      .map((course) => course.id),
  );
  return Array.from(new Set(courseIds)).filter((courseId) => activeIdsForLevel.has(courseId));
}
