'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startTestSchema } from '@/lib/validators';
import {
  getAcademicLevelFromCourseCode,
  getCustomDurationBounds,
  getQuestionCountBounds,
  isAssessmentAvailable,
  isValidCustomDuration,
  isValidQuestionCount,
  type AssessmentRunMode,
} from '@/lib/assessment-rules';

interface StudentCourse {
  id: string;
  course_code: string;
  title: string;
  duration_minutes: number;
  questions_per_test: number | null;
  is_active: boolean;
  show_result_to_student: boolean;
  max_attempts: number;
  attempts_used: number;
  in_progress_session_id: string | null;
  latest_result_session_id: string | null;
}

interface AssessmentOption {
  id: string;
  course_id: string;
  title: string;
  assessment_type: 'test' | 'exam';
  is_active: boolean;
  available_from: string | null;
  available_until: string | null;
  allow_exam_mode: boolean;
  allow_test_mode: boolean;
  allow_custom_time: boolean;
  exam_mode_duration_minutes: number;
  test_mode_duration_minutes: number;
  max_duration_minutes: number;
  min_custom_duration_minutes: number;
  minimum_questions: number;
  maximum_questions: number | null;
}

export default function AssessmentSelectionFlow({
  courses,
  assessments,
  questionCounts,
  assessmentLoadError,
}: {
  courses: StudentCourse[];
  assessments: AssessmentOption[];
  questionCounts: Record<string, number>;
  assessmentLoadError?: string;
}) {
  const router = useRouter();
  const [level, setLevel] = useState<number | null>(null);
  const [courseId, setCourseId] = useState('');
  const [assessmentId, setAssessmentId] = useState('');
  const [mode, setMode] = useState<AssessmentRunMode | ''>('');
  const [customDuration, setCustomDuration] = useState('');
  const [questionCount, setQuestionCount] = useState('');
  const [startError, setStartError] = useState('');
  const [starting, setStarting] = useState(false);

  const activeCourses = useMemo(() => courses.filter((course) => course.is_active), [courses]);
  const invalidCodeCount = useMemo(
    () => activeCourses.filter((course) => getAcademicLevelFromCourseCode(course.course_code) == null).length,
    [activeCourses],
  );
  const levels = useMemo(() => Array.from(new Set(
    activeCourses
      .map((course) => getAcademicLevelFromCourseCode(course.course_code))
      .filter((value): value is number => value != null),
  )).sort((a, b) => a - b), [activeCourses]);

  const coursesForLevel = useMemo(() => activeCourses.filter(
    (course) => getAcademicLevelFromCourseCode(course.course_code) === level,
  ), [activeCourses, level]);
  const selectedCourse = courses.find((course) => course.id === courseId) ?? null;
  const courseAssessments = useMemo(() => assessments.filter(
    (assessment) => assessment.course_id === courseId && isAssessmentAvailable(assessment),
  ), [assessments, courseId]);
  const selectedAssessment = courseAssessments.find((assessment) => assessment.id === assessmentId) ?? null;
  const poolCount = selectedCourse ? questionCounts[selectedCourse.id] ?? 0 : 0;
  const questionBounds = selectedAssessment && selectedCourse
    ? getQuestionCountBounds(
        selectedAssessment.minimum_questions,
        poolCount,
        selectedAssessment.maximum_questions,
        selectedCourse.questions_per_test,
      )
    : null;
  const customBounds = selectedAssessment
    ? getCustomDurationBounds(
        selectedAssessment.max_duration_minutes,
        selectedAssessment.min_custom_duration_minutes,
      )
    : null;

  const availableModes: Array<{ id: AssessmentRunMode; label: string; duration: number | null }> = [];
  if (selectedAssessment?.allow_exam_mode &&
    Number.isInteger(selectedAssessment.exam_mode_duration_minutes) &&
    selectedAssessment.exam_mode_duration_minutes > 0 &&
    selectedAssessment.exam_mode_duration_minutes <= selectedAssessment.max_duration_minutes) {
    availableModes.push({ id: 'exam', label: 'Exam Mode', duration: selectedAssessment.exam_mode_duration_minutes });
  }
  if (selectedAssessment?.allow_test_mode &&
    Number.isInteger(selectedAssessment.test_mode_duration_minutes) &&
    selectedAssessment.test_mode_duration_minutes > 0 &&
    selectedAssessment.test_mode_duration_minutes <= selectedAssessment.max_duration_minutes) {
    availableModes.push({ id: 'test', label: 'Test Mode', duration: selectedAssessment.test_mode_duration_minutes });
  }
  if (selectedAssessment?.allow_custom_time && customBounds) {
    availableModes.push({ id: 'custom', label: 'Custom Time', duration: null });
  }

  const selectedMode = availableModes.find((option) => option.id === mode) ?? null;
  const parsedQuestionCount = questionCount === '' ? NaN : Number(questionCount);
  const parsedCustomDuration = customDuration === '' ? NaN : Number(customDuration);
  const validQuestionCount = isValidQuestionCount(parsedQuestionCount, questionBounds);
  const validDuration = mode === 'custom'
    ? Boolean(selectedAssessment && isValidCustomDuration(
        parsedCustomDuration,
        selectedAssessment.max_duration_minutes,
        selectedAssessment.min_custom_duration_minutes,
      ))
    : Boolean(selectedMode && selectedMode.duration != null);
  const hasActiveAttempt = Boolean(selectedCourse?.in_progress_session_id);
  const attemptsRemain = Boolean(selectedCourse && selectedCourse.attempts_used < selectedCourse.max_attempts);

  function resetCourseSelection() {
    setCourseId('');
    setAssessmentId('');
    setMode('');
    setCustomDuration('');
    setQuestionCount('');
    setStartError('');
  }

  function chooseLevel(nextLevel: number) {
    setLevel(nextLevel);
    resetCourseSelection();
  }

  function chooseCourse(nextCourseId: string) {
    setCourseId(nextCourseId);
    setAssessmentId('');
    setMode('');
    setCustomDuration('');
    setQuestionCount('');
    setStartError('');
  }

  function chooseAssessment(nextAssessmentId: string) {
    const assessment = courseAssessments.find((candidate) => candidate.id === nextAssessmentId);
    setAssessmentId(nextAssessmentId);
    setStartError('');
    const modes = assessment ? [
      assessment.allow_exam_mode && assessment.exam_mode_duration_minutes > 0 && assessment.exam_mode_duration_minutes <= assessment.max_duration_minutes ? 'exam' as const : null,
      assessment.allow_test_mode && assessment.test_mode_duration_minutes > 0 && assessment.test_mode_duration_minutes <= assessment.max_duration_minutes ? 'test' as const : null,
      assessment.allow_custom_time && getCustomDurationBounds(assessment.max_duration_minutes, assessment.min_custom_duration_minutes) ? 'custom' as const : null,
    ].filter((value): value is AssessmentRunMode => value != null) : [];
    const preferredMode: AssessmentRunMode | undefined = assessment?.assessment_type === 'exam' ? 'exam' : 'test';
    setMode(preferredMode && modes.includes(preferredMode) ? preferredMode : modes[0] ?? '');
    const bounds = assessment && selectedCourse
      ? getQuestionCountBounds(assessment.minimum_questions, poolCount, assessment.maximum_questions, selectedCourse.questions_per_test)
      : null;
    setQuestionCount(bounds ? String(bounds.minExclusive + 1) : '');
    const durationBounds = assessment
      ? getCustomDurationBounds(assessment.max_duration_minutes, assessment.min_custom_duration_minutes)
      : null;
    setCustomDuration(durationBounds ? String(durationBounds.minMinutes) : '');
  }

  async function startAssessment() {
    if (!selectedCourse || !selectedAssessment || level == null || !mode) return;
    setStartError('');
    const body = {
      level,
      courseId: selectedCourse.id,
      assessmentId: selectedAssessment.id,
      mode,
      ...(mode === 'custom' ? { customDurationMinutes: parsedCustomDuration } : {}),
      questionCount: parsedQuestionCount,
    };
    const parsed = startTestSchema.safeParse(body);
    if (!parsed.success) {
      setStartError('Choose a valid duration and question count before starting.');
      return;
    }

    setStarting(true);
    try {
      const response = await fetch('/api/test/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 409 && payload.resumeSessionId) {
          router.push(`/test/${payload.resumeSessionId}`);
          return;
        }
        setStartError(payload.error || 'Could not start assessment.');
        return;
      }
      if (!payload.sessionId) {
        setStartError('The server did not return an assessment session.');
        return;
      }
      router.push(`/test/${payload.sessionId}`);
    } catch {
      setStartError('Could not reach the server. Please try again.');
    } finally {
      setStarting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Student portal</p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">Choose an assessment</h1>
          <p className="mt-2 text-sm text-slate-600">Start with your academic level, then choose an active course and an available Test or Exam option.</p>
        </div>
        <a href="/api/auth/student/logout" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Sign out</a>
      </header>

      {courses.some((course) => course.in_progress_session_id) && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <div>
            <h2 className="font-bold text-blue-950">You have an assessment in progress</h2>
            <p className="mt-1 text-sm text-blue-800">Resume your saved attempt. Its server-side timer and saved answers will continue.</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
            {courses.filter((course) => course.in_progress_session_id).map((course) => (
              <a key={course.id} href={`/test/${course.in_progress_session_id}`} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">
                Resume {course.course_code}
              </a>
            ))}
          </div>
        </section>
      )}

      {assessmentLoadError && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Assessment options could not be loaded. Ask an administrator to verify the assessment setup and database migration. {assessmentLoadError}
        </div>
      )}

      {activeCourses.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h2 className="text-lg font-bold text-slate-900">No active courses available</h2>
          <p className="mt-2 text-sm text-slate-600">There are no open courses at the moment. Please check back later.</p>
        </section>
      ) : (
        <>
          <section aria-labelledby="level-heading" className="space-y-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Step 1</p>
              <h2 id="level-heading" className="text-lg font-bold text-slate-900">Select your academic level</h2>
            </div>
            {levels.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                No active courses have a valid numeric course code. Course codes should contain one numeric course number, such as “CHM 101”.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {levels.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => chooseLevel(value)}
                    aria-pressed={level === value}
                    className={`rounded-xl border p-4 text-left transition ${level === value ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-100' : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/50'}`}
                  >
                    <span className="block text-xl font-extrabold text-slate-900">{value}</span>
                    <span className="text-sm text-slate-600">Level</span>
                    <span className="mt-2 block text-xs text-slate-500">{activeCourses.filter((course) => getAcademicLevelFromCourseCode(course.course_code) === value).length} available course(s)</span>
                  </button>
                ))}
              </div>
            )}
            {invalidCodeCount > 0 && <p className="text-xs text-amber-700">{invalidCodeCount} active course(s) have invalid codes and are excluded from level selection.</p>}
          </section>

          {level != null && (
            <section aria-labelledby="course-heading" className="space-y-3">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Step 2</p>
                  <h2 id="course-heading" className="text-lg font-bold text-slate-900">Choose a {level}-level course</h2>
                </div>
                <button type="button" onClick={() => chooseLevel(level)} className="text-sm font-semibold text-blue-700 hover:underline">Change level</button>
              </div>
              {coursesForLevel.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">No active courses are available at this level.</div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {coursesForLevel.map((course) => (
                    <article key={course.id} className={`rounded-xl border bg-white p-4 shadow-sm ${course.id === courseId ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-slate-900">{course.course_code}</h3>
                          <p className="mt-1 text-sm text-slate-600">{course.title}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-green-100 px-2 py-1 text-[10px] font-bold uppercase text-green-700">Open</span>
                      </div>
                      <p className="mt-3 text-xs text-slate-500">Attempts used: {course.attempts_used} / {course.max_attempts}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <button type="button" onClick={() => chooseCourse(course.id)} aria-pressed={course.id === courseId} className={`rounded-lg px-3 py-2 text-sm font-semibold ${course.id === courseId ? 'bg-blue-700 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                          {course.id === courseId ? 'Selected' : 'Choose course'}
                        </button>
                        {course.latest_result_session_id && course.show_result_to_student && (
                          <a href={`/result/${course.latest_result_session_id}`} className="text-xs font-semibold text-blue-700 hover:underline">Latest result</a>
                        )}
                        {course.attempts_used >= course.max_attempts && <span className="text-xs font-medium text-amber-700">Attempt limit reached</span>}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {selectedCourse && level != null && (
            <section aria-labelledby="assessment-heading" className="space-y-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Step 3</p>
                <h2 id="assessment-heading" className="text-lg font-bold text-slate-900">Choose a Test or Exam option</h2>
                <p className="text-sm text-slate-600">{selectedCourse.course_code} — {selectedCourse.title}</p>
              </div>
              {courseAssessments.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">No published assessment options are currently available for this course.</div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {courseAssessments.map((assessment) => (
                    <button
                      key={assessment.id}
                      type="button"
                      onClick={() => chooseAssessment(assessment.id)}
                      aria-pressed={assessment.id === assessmentId}
                      className={`rounded-xl border p-4 text-left transition ${assessment.id === assessmentId ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40'}`}
                    >
                      <span className="inline-flex rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-600">{assessment.assessment_type}</span>
                      <span className="mt-2 block font-bold text-slate-900">{assessment.title}</span>
                      <span className="mt-2 block text-xs text-slate-500">Question bank: {questionCounts[selectedCourse.id] ?? 0} available</span>
                      {assessment.available_until && <span className="mt-1 block text-xs text-slate-500">Available until {new Date(assessment.available_until).toLocaleString()}</span>}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {selectedAssessment && selectedCourse && level != null && (
            <section aria-labelledby="setup-heading" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Step 4</p>
                <h2 id="setup-heading" className="text-lg font-bold text-slate-900">Set up your attempt</h2>
                <p className="text-sm text-slate-600">{selectedAssessment.title} · {selectedCourse.course_code}</p>
              </div>

              {availableModes.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No valid run modes are configured for this option. Contact an administrator.</div>
              ) : (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-slate-700">Choose a run mode</legend>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {availableModes.map((option) => (
                      <label key={option.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${mode === option.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                        <input type="radio" name="run-mode" value={option.id} checked={mode === option.id} onChange={() => setMode(option.id)} className="mt-1" />
                        <span>
                          <span className="block font-bold text-slate-900">{option.label}</span>
                          <span className="mt-1 block text-xs text-slate-500">{option.id === 'custom' ? `Choose ${customBounds?.minMinutes}–${customBounds?.maxMinutes} minutes` : `${option.duration} minutes (admin preset)`}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {mode === 'custom' && customBounds && (
                <div className="max-w-sm">
                  <label htmlFor="custom-duration" className="mb-1 block text-sm font-semibold text-slate-700">Custom duration (minutes)</label>
                  <input id="custom-duration" type="number" min={customBounds.minMinutes} max={customBounds.maxMinutes} step={1} value={customDuration} onChange={(event) => setCustomDuration(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100" />
                  <p className="mt-1 text-xs text-slate-500">Maximum allowed: {selectedAssessment.max_duration_minutes} − 5 = {customBounds.maxMinutes} minutes.</p>
                </div>
              )}

              <div className="max-w-sm">
                <label htmlFor="question-count" className="mb-1 block text-sm font-semibold text-slate-700">Number of questions</label>
                {questionBounds ? (
                  <>
                    <input id="question-count" type="number" min={questionBounds.minExclusive + 1} max={questionBounds.maxInclusive} step={1} value={questionCount} onChange={(event) => setQuestionCount(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100" />
                    <p className="mt-1 text-xs text-slate-500">Choose more than {questionBounds.minExclusive}; maximum available is {questionBounds.maxInclusive}.</p>
                  </>
                ) : (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">There are not enough questions to exceed the administrator minimum ({selectedAssessment.minimum_questions}). Ask an administrator to update the assessment settings or question bank.</p>
                )}
              </div>

              <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">Review before starting</p>
                <ul className="mt-2 space-y-1 text-xs sm:text-sm">
                  <li>Level: {level}</li>
                  <li>Course: {selectedCourse.course_code} — {selectedCourse.title}</li>
                  <li>Assessment: {selectedAssessment.title} ({selectedAssessment.assessment_type})</li>
                  <li>Mode: {selectedMode?.label ?? (mode === 'custom' ? 'Custom Time' : 'Not selected')}</li>
                  <li>Duration: {mode === 'custom' ? (Number.isInteger(parsedCustomDuration) ? `${parsedCustomDuration} minutes` : 'Choose a valid duration') : selectedMode?.duration != null ? `${selectedMode.duration} minutes` : 'Not selected'}</li>
                  <li>Questions: {Number.isInteger(parsedQuestionCount) ? parsedQuestionCount : 'Choose a valid count'}</li>
                </ul>
              </div>

              {startError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{startError}</div>}
              {hasActiveAttempt && <p className="text-sm font-medium text-amber-700">Resume the active attempt above before starting another attempt for this course.</p>}
              {!attemptsRemain && <p className="text-sm font-medium text-amber-700">You have used the allowed attempts for this course.</p>}

              <button
                type="button"
                onClick={() => void startAssessment()}
                disabled={starting || !selectedMode || !validQuestionCount || !validDuration || hasActiveAttempt || !attemptsRemain || !questionBounds}
                className="inline-flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-blue-700 to-indigo-600 px-5 py-3.5 font-bold text-white shadow-md transition hover:from-blue-800 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {starting ? 'Starting assessment…' : 'Start assessment'}
              </button>
              <p className="text-xs text-slate-500">The server starts the timer only after validating and creating your attempt.</p>
            </section>
          )}
        </>
      )}
    </main>
  );
}
