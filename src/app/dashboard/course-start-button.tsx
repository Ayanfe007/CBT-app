'use client';

import Link from 'next/link';

interface CourseStartButtonProps {
  course: {
    id: string;
    course_code: string;
    title: string;
    status: 'not_started' | 'in_progress' | 'completed';
    is_active: boolean;
    attempts_used: number;
    max_attempts: number;
  };
  label?: string;
}

/** Retake navigation now returns to the selection flow; attempts require an explicit assessment configuration. */
export default function CourseStartButton({ label }: CourseStartButtonProps) {
  return (
    <Link
      href="/dashboard"
      className="block w-full rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white transition hover:bg-blue-700"
    >
      {label ?? 'Choose an assessment'}
    </Link>
  );
}
