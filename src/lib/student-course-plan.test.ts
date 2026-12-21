import { describe, expect, it } from 'vitest';
import {
  arePlannedCoursesValid,
  filterPlannedCourseIds,
  isValidCoursePlanLevel,
  type CoursePlanCourse,
} from './student-course-plan';

const courses: CoursePlanCourse[] = [
  { id: '10000000-0000-4000-8000-000000000001', course_code: 'CHM 101', is_active: true },
  { id: '10000000-0000-4000-8000-000000000002', course_code: 'PHY101', is_active: true },
  { id: '10000000-0000-4000-8000-000000000003', course_code: 'BIO 201', is_active: true },
  { id: '10000000-0000-4000-8000-000000000004', course_code: 'MTH 102', is_active: false },
  { id: '10000000-0000-4000-8000-000000000005', course_code: 'not-a-course', is_active: true },
];

describe('student course-plan validation', () => {
  it('accepts only 100-step academic levels in the supported course-code range', () => {
    expect(isValidCoursePlanLevel(100)).toBe(true);
    expect(isValidCoursePlanLevel(9900)).toBe(true);
    expect(isValidCoursePlanLevel(150)).toBe(false);
    expect(isValidCoursePlanLevel(0)).toBe(false);
    expect(isValidCoursePlanLevel(10000)).toBe(false);
  });

  it('allows any active course at the selected level without an assignment check', () => {
    expect(arePlannedCoursesValid(100, [courses[0].id, courses[1].id], courses)).toBe(true);
  });

  it('rejects inactive, unknown, wrong-level, and duplicate course IDs', () => {
    expect(arePlannedCoursesValid(100, [courses[2].id], courses)).toBe(false);
    expect(arePlannedCoursesValid(100, [courses[3].id], courses)).toBe(false);
    expect(arePlannedCoursesValid(100, ['10000000-0000-4000-8000-000000000099'], courses)).toBe(false);
    expect(arePlannedCoursesValid(100, [courses[0].id, courses[0].id], courses)).toBe(false);
  });

  it('filters stale selections before displaying a saved plan', () => {
    expect(filterPlannedCourseIds(100, [courses[0].id, courses[2].id, courses[3].id, courses[0].id], courses))
      .toEqual([courses[0].id]);
  });
});
