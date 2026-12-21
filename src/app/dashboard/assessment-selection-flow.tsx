'use client';

import { useMemo, useRef, useState } from 'react';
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
import { filterPlannedCourseIds } from '@/lib/student-course-plan';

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
  exam_mode_question_count: number;
  test_mode_question_count: number;
  max_duration_minutes: number;
  min_custom_duration_minutes: number;
  minimum_questions: number;
  maximum_questions: number | null;
}

const FLOW_STEPS = [
  { title: 'Pick your level', shortTitle: 'Level' },
  { title: 'Build your course list', shortTitle: 'My courses' },
  { title: 'Choose one to start', shortTitle: 'Pick a course' },
  { title: 'Choose your mode', shortTitle: 'Start' },
] as const;

const COURSE_ACCENTS = [
  'from-sky-500 to-cyan-400',
  'from-violet-500 to-fuchsia-400',
  'from-emerald-500 to-teal-400',
  'from-amber-500 to-orange-400',
  'from-rose-500 to-pink-400',
  'from-indigo-500 to-blue-400',
] as const;

function ArrowRightIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 20 20" fill="none">
      <path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 20 20" fill="none">
      <path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SparklesIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none">
      <path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Z" fill="currentColor" />
      <path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" fill="currentColor" />
    </svg>
  );
}

function StepHeading({
  number,
  title,
  description,
}: {
  number: number;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-4">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-sm font-black text-white shadow-lg shadow-indigo-200">
        0{number}
      </span>
      <div>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-indigo-600">Step 0{number} <span className="text-slate-400">/ 04</span></p>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">{title}</h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">{description}</p>
      </div>
    </div>
  );
}

export default function AssessmentSelectionFlow({
  courses,
  assessments,
  questionCounts,
  assessmentLoadError,
  initialPlan,
  pastQuestionsUrl,
}: {
  courses: StudentCourse[];
  assessments: AssessmentOption[];
  questionCounts: Record<string, number>;
  assessmentLoadError?: string;
  initialPlan: { level: number; courseIds: string[] } | null;
  pastQuestionsUrl: string | null;
}) {
  const router = useRouter();
  const savedLevel = initialPlan && courses.some(
    (course) => course.is_active && getAcademicLevelFromCourseCode(course.course_code) === initialPlan.level,
  ) ? initialPlan.level : null;
  const savedCourseIds = savedLevel == null
    ? []
    : filterPlannedCourseIds(savedLevel, initialPlan?.courseIds ?? [], courses);
  const [currentStep, setCurrentStep] = useState(savedLevel == null ? 1 : savedCourseIds.length > 0 ? 3 : 2);
  const [level, setLevel] = useState<number | null>(savedLevel);
  const [plannedCourseIds, setPlannedCourseIds] = useState<string[]>(savedCourseIds);
  const [courseId, setCourseId] = useState('');
  const [assessmentId, setAssessmentId] = useState('');
  const [mode, setMode] = useState<AssessmentRunMode | ''>('');
  const [customDuration, setCustomDuration] = useState('');
  const [questionCount, setQuestionCount] = useState('');
  const [startError, setStartError] = useState('');
  const [starting, setStarting] = useState(false);
  const [planSaveStatus, setPlanSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [planHasSaved, setPlanHasSaved] = useState(savedLevel != null);
  const [planSaveError, setPlanSaveError] = useState('');
  const planSaveSequence = useRef(0);
  const planSaveQueue = useRef<Promise<boolean>>(Promise.resolve(true));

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
  const plannedCourses = useMemo(
    () => coursesForLevel.filter((course) => plannedCourseIds.includes(course.id)),
    [coursesForLevel, plannedCourseIds],
  );
  const availableAssessments = useMemo(
    () => assessments.filter((assessment) => isAssessmentAvailable(assessment)),
    [assessments],
  );
  const assessmentCountByCourse = useMemo(() => {
    const counts = new Map<string, number>();
    for (const assessment of availableAssessments) {
      counts.set(assessment.course_id, (counts.get(assessment.course_id) ?? 0) + 1);
    }
    return counts;
  }, [availableAssessments]);

  const selectedCourse = plannedCourses.find((course) => course.id === courseId) ?? null;
  const courseAssessments = useMemo(
    () => availableAssessments.filter((assessment) => assessment.course_id === courseId),
    [availableAssessments, courseId],
  );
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

  const availableModes: Array<{ id: AssessmentRunMode; label: string; description: string; duration: number | null; questionCount: number | null }> = [];
  if (selectedAssessment?.allow_exam_mode &&
    Number.isInteger(selectedAssessment.exam_mode_duration_minutes) &&
    selectedAssessment.exam_mode_duration_minutes > 0 &&
    selectedAssessment.exam_mode_duration_minutes <= selectedAssessment.max_duration_minutes) {
    availableModes.push({
      id: 'exam',
      label: 'Exam Mode',
      description: 'A focused, exam-style sitting.',
      duration: selectedAssessment.exam_mode_duration_minutes,
      questionCount: selectedAssessment.exam_mode_question_count,
    });
  }
  if (selectedAssessment?.allow_test_mode &&
    Number.isInteger(selectedAssessment.test_mode_duration_minutes) &&
    selectedAssessment.test_mode_duration_minutes > 0 &&
    selectedAssessment.test_mode_duration_minutes <= selectedAssessment.max_duration_minutes) {
    availableModes.push({
      id: 'test',
      label: 'Test Mode',
      description: 'A structured practice session.',
      duration: selectedAssessment.test_mode_duration_minutes,
      questionCount: selectedAssessment.test_mode_question_count,
    });
  }
  if (selectedAssessment?.allow_custom_time && customBounds) {
    availableModes.push({
      id: 'custom',
      label: 'Custom Time',
      description: 'Choose a duration and question count that work for you.',
      duration: null,
      questionCount: null,
    });
  }

  const selectedMode = availableModes.find((option) => option.id === mode) ?? null;
  const parsedQuestionCount = questionCount === '' ? NaN : Number(questionCount);
  const parsedCustomDuration = customDuration === '' ? NaN : Number(customDuration);
  const effectiveQuestionCount = mode === 'custom'
    ? parsedQuestionCount
    : selectedMode?.questionCount ?? NaN;
  const validQuestionCount = isValidQuestionCount(effectiveQuestionCount, questionBounds);
  const validDuration = mode === 'custom'
    ? Boolean(selectedAssessment && isValidCustomDuration(
        parsedCustomDuration,
        selectedAssessment.max_duration_minutes,
        selectedAssessment.min_custom_duration_minutes,
      ))
    : Boolean(selectedMode && selectedMode.duration != null);
  const hasActiveAttempt = Boolean(selectedCourse?.in_progress_session_id);
  const attemptsRemain = Boolean(selectedCourse && selectedCourse.attempts_used < selectedCourse.max_attempts);
  const inProgressCourses = courses.filter((course) => course.in_progress_session_id);

  const stepComplete = [
    level != null,
    plannedCourseIds.length > 0,
    Boolean(selectedCourse && selectedAssessment),
    Boolean(selectedMode && validDuration && validQuestionCount),
  ];

  function canVisitStep(step: number) {
    if (step === 1) return true;
    if (step === 2) return level != null;
    if (step === 3) return level != null && plannedCourseIds.length > 0;
    if (step === 4) return Boolean(selectedCourse && selectedAssessment);
    return false;
  }

  function saveCoursePlan(nextLevel: number, nextCourseIds: string[]): Promise<boolean> {
    const sequence = ++planSaveSequence.current;
    setPlanSaveStatus('saving');
    setPlanSaveError('');

    const request = planSaveQueue.current
      .catch(() => false)
      .then(async () => {
        const response = await fetch('/api/student/course-plan', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ level: nextLevel, courseIds: nextCourseIds }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Your course plan could not be saved.');
        return true;
      });

    planSaveQueue.current = request;
    void request.then(
      () => {
        if (sequence === planSaveSequence.current) {
          setPlanSaveStatus('saved');
          setPlanHasSaved(true);
          setPlanSaveError('');
        }
      },
      (error: unknown) => {
        if (sequence === planSaveSequence.current) {
          setPlanSaveStatus('error');
          setPlanSaveError(error instanceof Error ? error.message : 'Your course plan could not be saved.');
        }
      },
    );
    return request;
  }

  function resetAttemptConfiguration() {
    setAssessmentId('');
    setMode('');
    setCustomDuration('');
    setQuestionCount('');
    setStartError('');
  }

  function chooseLevel(nextLevel: number) {
    if (level !== nextLevel) {
      setLevel(nextLevel);
      setPlannedCourseIds([]);
      setCourseId('');
      resetAttemptConfiguration();
      void saveCoursePlan(nextLevel, []);
    }
    setCurrentStep(2);
  }

  function updatePlannedCourses(nextIds: string[]) {
    const uniqueIds = Array.from(new Set(nextIds));
    setPlannedCourseIds(uniqueIds);
    if (courseId && !uniqueIds.includes(courseId)) {
      setCourseId('');
      resetAttemptConfiguration();
    }
    if (level != null) void saveCoursePlan(level, uniqueIds);
  }

  function togglePlannedCourse(nextCourseId: string) {
    const nextIds = plannedCourseIds.includes(nextCourseId)
      ? plannedCourseIds.filter((id) => id !== nextCourseId)
      : [...plannedCourseIds, nextCourseId];
    updatePlannedCourses(nextIds);
  }

  function chooseCourse(nextCourseId: string) {
    setCourseId(nextCourseId);
    resetAttemptConfiguration();
  }

  function chooseAssessment(nextAssessmentId: string) {
    const assessment = courseAssessments.find((candidate) => candidate.id === nextAssessmentId);
    setAssessmentId(nextAssessmentId);
    setMode('');
    setStartError('');
    const bounds = assessment && selectedCourse
      ? getQuestionCountBounds(
          assessment.minimum_questions,
          poolCount,
          assessment.maximum_questions,
          selectedCourse.questions_per_test,
        )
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
      questionCount: effectiveQuestionCount,
    };
    const parsed = startTestSchema.safeParse(body);
    if (!parsed.success) {
      setStartError('Choose a valid duration and question count before starting.');
      return;
    }

    setStarting(true);
    try {
      const planSaved = await planSaveQueue.current.catch(() => false);
      if (!planSaved) {
        setStartError('Your course plan could not be saved. Please wait, try saving again, and then start the assessment.');
        return;
      }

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
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,_#edf2ff_0%,_#f7f8ff_38%,_#f8fafc_100%)] text-slate-900">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <header className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-800 p-6 text-white shadow-2xl shadow-indigo-200/70 sm:p-9">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 rounded-full bg-cyan-300/20 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-fuchsia-400/20 blur-3xl" />
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-cyan-100 backdrop-blur">
                <SparklesIcon /> Gracious CBT · Student portal
              </div>
              <h1 className="mt-5 text-3xl font-black leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                Make your next <span className="bg-gradient-to-r from-cyan-200 to-fuchsia-200 bg-clip-text text-transparent">great result.</span>
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-indigo-100 sm:text-base">
                Build your course list, choose what to focus on today, and get straight into your assessment.
              </p>
            </div>
            <a href="/api/auth/student/logout" className="relative z-10 inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/40">
              Sign out <span aria-hidden="true">↗</span>
            </a>
          </div>

          <div className="relative z-10 mt-7 grid grid-cols-2 gap-3 sm:max-w-2xl sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-200">Your level</p>
              <p className="mt-1 text-lg font-extrabold">{level != null ? `${level} level` : 'Not chosen'}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-200">Course plan</p>
              <p className="mt-1 text-lg font-extrabold">{plannedCourseIds.length} selected</p>
            </div>
            <div className="col-span-2 rounded-2xl border border-white/10 bg-white/10 p-3.5 backdrop-blur-sm sm:col-span-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-200">Your next step</p>
              <p className="mt-1 text-lg font-extrabold">{FLOW_STEPS[currentStep - 1]?.shortTitle}</p>
            </div>
          </div>
        </header>

        <p aria-live="polite" className={`rounded-xl px-4 py-3 text-sm ${planSaveStatus === 'error' ? 'border border-red-200 bg-red-50 text-red-800' : planSaveStatus === 'saving' ? 'border border-indigo-100 bg-indigo-50 text-indigo-800' : 'border border-emerald-100 bg-emerald-50 text-emerald-800'}`}>
          {planSaveStatus === 'saving'
            ? 'Saving your course plan to your account…'
            : planSaveStatus === 'error'
              ? `The latest course-plan change was not saved. ${planSaveError}`
              : planHasSaved
                ? 'Your course plan is saved to your account and will be available on your other devices.'
                : 'Choose a level and courses to save your course plan to your account.'}
        </p>

        {pastQuestionsUrl && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-orange-50 p-5 shadow-lg shadow-amber-100/60">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-700">Study resource</p>
              <h2 className="mt-1 text-lg font-extrabold text-slate-950">Past questions</h2>
              <p className="mt-1 text-sm text-slate-600">Open the shared view-only folder to practise with past questions.</p>
            </div>
            <a href={pastQuestionsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-extrabold text-white shadow-md shadow-amber-200 transition hover:bg-amber-800">
              Open shared folder <ArrowRightIcon />
            </a>
          </section>
        )}

        {inProgressCourses.length > 0 && (
          <section className="rounded-3xl border border-sky-200 bg-gradient-to-r from-sky-50 via-white to-indigo-50 p-5 shadow-lg shadow-sky-100/70 sm:flex sm:items-center sm:justify-between sm:gap-5">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-sky-700">Pick up where you left off</p>
              <h2 className="mt-1 text-lg font-extrabold text-slate-950">You have an assessment in progress</h2>
              <p className="mt-1 text-sm text-slate-600">Your saved answers and server-side timer are ready when you are.</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
              {inProgressCourses.map((course) => (
                <a key={course.id} href={`/test/${course.in_progress_session_id}`} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-sky-200 transition hover:bg-sky-800">
                  Resume {course.course_code} <ArrowRightIcon />
                </a>
              ))}
            </div>
          </section>
        )}

        {assessmentLoadError && (
          <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Assessment options could not be loaded. Ask an administrator to verify the assessment setup and database migration. {assessmentLoadError}
          </div>
        )}

        <nav aria-label="Assessment setup progress" className="rounded-3xl border border-white bg-white/90 p-3 shadow-xl shadow-indigo-100/50 backdrop-blur sm:p-4">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FLOW_STEPS.map((step, index) => {
              const stepNumber = index + 1;
              const completed = stepComplete[index];
              const enabled = canVisitStep(stepNumber);
              return (
                <li key={step.title}>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(stepNumber)}
                    disabled={!enabled}
                    aria-current={currentStep === stepNumber ? 'step' : undefined}
                    className={`flex min-h-[68px] w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 ${currentStep === stepNumber ? 'bg-indigo-50 ring-1 ring-indigo-200' : 'hover:bg-slate-50'} disabled:cursor-not-allowed disabled:opacity-45`}
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black ${completed ? 'bg-emerald-500 text-white' : currentStep === stepNumber ? 'bg-indigo-700 text-white shadow-md shadow-indigo-200' : 'bg-slate-100 text-slate-500'}`}>
                      {completed ? <CheckIcon /> : `0${stepNumber}`}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[9px] font-extrabold uppercase tracking-[0.15em] text-slate-400">STEP 0{stepNumber}</span>
                      <span className={`mt-0.5 block text-xs font-extrabold sm:text-sm ${currentStep === stepNumber ? 'text-indigo-950' : 'text-slate-700'}`}>{step.shortTitle}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-500 to-fuchsia-500 transition-all duration-500" style={{ width: `${((currentStep - 1) / 3) * 100}%` }} />
          </div>
        </nav>

        {activeCourses.length === 0 ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl shadow-indigo-100/50">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700"><SparklesIcon /></span>
            <h2 className="mt-4 text-xl font-extrabold text-slate-950">No active courses just yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">There are no open courses at the moment. Please check back later.</p>
          </section>
        ) : (
          <>
            {currentStep === 1 && (
              <section className="rounded-[2rem] border border-white bg-white p-5 shadow-xl shadow-indigo-100/60 sm:p-8">
                <StepHeading
                  number={1}
                  title="Where are you in your journey?"
                  description="Choose your academic level and we’ll bring the matching courses into view."
                />
                {levels.length === 0 ? (
                  <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    No active courses have a valid numeric course code. Course codes should contain one numeric course number, such as “CHM 101”.
                  </div>
                ) : (
                  <>
                    <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {levels.map((value, index) => {
                        const count = coursesForLevel.length > 0 && level === value
                          ? coursesForLevel.length
                          : activeCourses.filter((course) => getAcademicLevelFromCourseCode(course.course_code) === value).length;
                        const selected = level === value;
                        const accent = COURSE_ACCENTS[index % COURSE_ACCENTS.length];
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => chooseLevel(value)}
                            aria-pressed={selected}
                            className={`group relative overflow-hidden rounded-2xl border p-5 text-left transition duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 ${selected ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-200 bg-gradient-to-br from-white to-slate-50 hover:border-indigo-300 hover:shadow-lg'}`}
                          >
                            <span aria-hidden="true" className={`absolute -right-7 -top-8 h-28 w-28 rounded-full bg-gradient-to-br ${accent} opacity-10 transition group-hover:scale-125`} />
                            <span className="relative inline-flex items-center gap-2 rounded-full bg-white px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.16em] text-slate-500 shadow-sm">Academic level</span>
                            <span className="relative mt-4 flex items-end justify-between gap-2">
                              <span className="text-4xl font-black tracking-tight text-slate-950">{value}</span>
                              <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${accent} text-white shadow-md`}>
                                <ArrowRightIcon />
                              </span>
                            </span>
                            <span className="relative mt-1 block text-sm font-semibold text-slate-600">{count} active {count === 1 ? 'course' : 'courses'}</span>
                          </button>
                        );
                      })}
                    </div>
                    {invalidCodeCount > 0 && (
                      <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
                        {invalidCodeCount} active course(s) have invalid course codes and are excluded from level selection.
                      </p>
                    )}
                  </>
                )}
              </section>
            )}

            {currentStep === 2 && level != null && (
              <section className="rounded-[2rem] border border-white bg-white p-5 shadow-xl shadow-indigo-100/60 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <StepHeading
                    number={2}
                    title="Build your course list"
                    description={`Select every ${level}-level course you plan to work on. You can take them one at a time, starting with your pick in the next step.`}
                  />
                  <div aria-live="polite" className="rounded-2xl bg-indigo-50 px-4 py-2 text-sm font-extrabold text-indigo-800">
                    {plannedCourseIds.length} selected
                  </div>
                </div>

                {coursesForLevel.length === 0 ? (
                  <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">No active courses are available at this level.</div>
                ) : (
                  <>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3">
                      <p className="text-sm font-bold text-slate-700">Your {level}-level courses</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => updatePlannedCourses(coursesForLevel.map((course) => course.id))} className="rounded-lg px-3 py-2 text-xs font-extrabold text-indigo-700 transition hover:bg-white hover:shadow-sm">Select all</button>
                        <button type="button" onClick={() => updatePlannedCourses([])} disabled={plannedCourseIds.length === 0} className="rounded-lg px-3 py-2 text-xs font-extrabold text-slate-500 transition hover:bg-white hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">Clear</button>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {coursesForLevel.map((course, index) => {
                        const selected = plannedCourseIds.includes(course.id);
                        const assessmentCount = assessmentCountByCourse.get(course.id) ?? 0;
                        const accent = COURSE_ACCENTS[index % COURSE_ACCENTS.length];
                        const badge = course.course_code.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'CB';
                        return (
                          <button
                            key={course.id}
                            type="button"
                            onClick={() => togglePlannedCourse(course.id)}
                            aria-pressed={selected}
                            aria-label={`${selected ? 'Remove' : 'Add'} ${course.course_code} ${course.title} ${selected ? 'from' : 'to'} your course list`}
                            className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 ${selected ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-100 shadow-lg shadow-indigo-100/60' : 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-md'}`}
                          >
                            <span aria-hidden="true" className={`absolute -right-8 -top-10 h-28 w-28 rounded-full bg-gradient-to-br ${accent} opacity-[0.08] transition group-hover:scale-125`} />
                            <span className="relative flex items-start gap-3">
                              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${accent} text-xs font-black tracking-wide text-white shadow-md`}>{badge}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block font-extrabold text-slate-950">{course.course_code}</span>
                                <span className="mt-1 block min-h-10 text-sm leading-5 text-slate-600">{course.title}</span>
                              </span>
                              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${selected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-transparent group-hover:border-indigo-400'}`}>
                                <CheckIcon className="h-3.5 w-3.5" />
                              </span>
                            </span>
                            <span className="relative mt-4 flex flex-wrap gap-2 border-t border-slate-200/70 pt-3 text-[11px] font-semibold text-slate-500">
                              <span className="rounded-full bg-white px-2.5 py-1">{questionCounts[course.id] ?? 0} questions</span>
                              <span className="rounded-full bg-white px-2.5 py-1">{assessmentCount} {assessmentCount === 1 ? 'assessment' : 'assessments'}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                      <button type="button" onClick={() => setCurrentStep(1)} className="rounded-xl px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950">← Change level</button>
                      <button type="button" onClick={() => setCurrentStep(3)} disabled={plannedCourseIds.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-700 to-violet-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition hover:from-indigo-800 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-45">
                        Choose a course to start <ArrowRightIcon />
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}

            {currentStep === 3 && level != null && (
              <section className="rounded-[2rem] border border-white bg-white p-5 shadow-xl shadow-indigo-100/60 sm:p-8">
                <StepHeading
                  number={3}
                  title="Choose one course to start with"
                  description="Your saved course list is ready. Pick one course now; you can manage the list or change your level separately at any time."
                />

                <div className="mt-5 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setCurrentStep(2)} className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-extrabold text-indigo-800 transition hover:bg-indigo-100">
                    Manage, add, or remove courses
                  </button>
                  <button type="button" onClick={() => { setCourseId(''); resetAttemptConfiguration(); setCurrentStep(1); }} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-extrabold text-slate-700 transition hover:bg-slate-50">
                    Change level
                  </button>
                </div>

                {plannedCourses.length === 0 ? (
                  <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your course list is empty. Go back and select at least one course.</div>
                ) : (
                  <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {plannedCourses.map((course, index) => {
                      const selected = course.id === courseId;
                      const assessmentCount = assessmentCountByCourse.get(course.id) ?? 0;
                      const accent = COURSE_ACCENTS[index % COURSE_ACCENTS.length];
                      return (
                        <div key={course.id}>
                          <button
                            type="button"
                            onClick={() => chooseCourse(course.id)}
                            aria-pressed={selected}
                            className={`group relative flex min-h-40 w-full items-start gap-3 overflow-hidden rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 ${selected ? 'border-violet-500 bg-violet-50 ring-2 ring-violet-100 shadow-lg shadow-violet-100/60' : 'border-slate-200 bg-white hover:border-violet-300 hover:shadow-md'}`}
                          >
                            <span aria-hidden="true" className={`absolute -right-10 -top-10 h-28 w-28 rounded-full bg-gradient-to-br ${accent} opacity-[0.08]`} />
                            <span className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${accent} text-[10px] font-black tracking-wide text-white shadow-md`}>
                              {course.course_code.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase()}
                            </span>
                            <span className="relative min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="font-extrabold text-slate-950">{course.course_code}</span>
                                {selected && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-violet-700">Selected</span>}
                              </span>
                              <span className="mt-1 block text-sm leading-5 text-slate-600">{course.title}</span>
                              <span className="mt-3 block text-xs font-semibold text-slate-500">{assessmentCount} available {assessmentCount === 1 ? 'assessment' : 'assessments'}</span>
                              <span className="mt-1 block text-[11px] text-slate-500">Attempts used: {course.attempts_used} / {course.max_attempts}</span>
                            </span>
                          </button>
                          {course.latest_result_session_id && course.show_result_to_student && (
                            <a href={`/result/${course.latest_result_session_id}`} className="mt-2 inline-block text-xs font-bold text-indigo-700 hover:underline">View latest result</a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedCourse && (
                  <div className="mt-7 rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 to-white p-4 sm:p-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-indigo-600">Now choose your assessment</p>
                        <h3 className="mt-1 text-lg font-extrabold text-slate-950">{selectedCourse.course_code} <span className="font-semibold text-slate-500">· {selectedCourse.title}</span></h3>
                      </div>
                      <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-600 shadow-sm">{courseAssessments.length} available</span>
                    </div>

                    {courseAssessments.length === 0 ? (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No published assessment options are currently available for this course.</div>
                    ) : (
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {courseAssessments.map((assessment, index) => {
                          const selected = assessment.id === assessmentId;
                          const accent = COURSE_ACCENTS[(index + 2) % COURSE_ACCENTS.length];
                          return (
                            <button
                              key={assessment.id}
                              type="button"
                              onClick={() => chooseAssessment(assessment.id)}
                              aria-pressed={selected}
                              className={`rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 ${selected ? 'border-indigo-600 bg-white ring-2 ring-indigo-100 shadow-md' : 'border-slate-200 bg-white/70 hover:border-indigo-300 hover:bg-white'}`}
                            >
                              <span className="flex items-center justify-between gap-3">
                                <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${accent} text-[10px] font-black uppercase text-white`}>{assessment.assessment_type === 'exam' ? 'EX' : 'TE'}</span>
                                <span className={`rounded-full px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.12em] ${selected ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>{assessment.assessment_type}</span>
                              </span>
                              <span className="mt-3 block font-extrabold text-slate-950">{assessment.title}</span>
                              <span className="mt-1 block text-xs text-slate-500">Question bank: {questionCounts[selectedCourse.id] ?? 0} available</span>
                              {assessment.available_until && <span className="mt-2 block text-[11px] text-slate-500">Available until {new Date(assessment.available_until).toLocaleString()}</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {selectedCourse?.in_progress_session_id && (
                  <p className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
                    You already have an attempt in progress for this course. <a href={`/test/${selectedCourse.in_progress_session_id}`} className="font-extrabold underline">Resume it here.</a>
                  </p>
                )}
                {selectedCourse && selectedCourse.attempts_used >= selectedCourse.max_attempts && (
                  <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">You have used the allowed attempts for this course. You can still view the assessment setup, but you cannot start another attempt.</p>
                )}

                <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                  <button type="button" onClick={() => setCurrentStep(2)} className="rounded-xl px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950">← Edit course list</button>
                  <button type="button" onClick={() => setCurrentStep(4)} disabled={!selectedCourse || !selectedAssessment} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-700 to-violet-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition hover:from-indigo-800 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-45">
                    Continue to mode <ArrowRightIcon />
                  </button>
                </div>
              </section>
            )}

            {currentStep === 4 && selectedAssessment && selectedCourse && level != null && (
              <section className="rounded-[2rem] border border-white bg-white p-5 shadow-xl shadow-indigo-100/60 sm:p-8">
                <StepHeading
                  number={4}
                  title="How do you want to take it?"
                  description="Exam and Test use the administrator-set time and question count. In Custom Time, you can choose both within the allowed limits."
                />

                <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-r from-slate-950 to-indigo-950 p-4 text-white">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-xs font-black">{selectedCourse.course_code.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[9px] font-extrabold uppercase tracking-[0.16em] text-indigo-200">Your assessment</span>
                    <span className="mt-0.5 block truncate text-sm font-extrabold sm:text-base">{selectedCourse.title} · {selectedAssessment.title}</span>
                  </span>
                  <button type="button" onClick={() => setCurrentStep(3)} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20">Change</button>
                </div>

                {availableModes.length === 0 ? (
                  <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No valid run modes are configured for this assessment. Contact an administrator.</div>
                ) : (
                  <fieldset className="mt-7">
                    <legend className="text-sm font-extrabold text-slate-900">Choose your run mode</legend>
                    <p className="mt-1 text-xs text-slate-500">Exam/Test time and question counts are preset by your administrator. Custom Time is adjustable within the limits shown.</p>
                    <div className="mt-4 grid gap-3 md:grid-cols-3">
                      {availableModes.map((option) => {
                        const selected = mode === option.id;
                        const accent = option.id === 'exam'
                          ? 'from-rose-500 to-orange-400'
                          : option.id === 'test'
                            ? 'from-sky-500 to-indigo-500'
                            : 'from-violet-500 to-fuchsia-500';
                        const badge = option.id === 'exam' ? 'EX' : option.id === 'test' ? 'TE' : 'CT';
                        return (
                          <label key={option.id} className={`group flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition hover:-translate-y-0.5 focus-within:ring-4 focus-within:ring-indigo-100 ${selected ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-300'}`}>
                            <input type="radio" name="run-mode" value={option.id} checked={selected} onChange={() => setMode(option.id)} className="mt-1 h-4 w-4 accent-indigo-700" />
                            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${accent} text-[10px] font-black text-white shadow-md`}>{badge}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-extrabold text-slate-950">{option.label}</span>
                              <span className="mt-1 block text-xs leading-5 text-slate-500">{option.description}</span>
                              <span className="mt-3 inline-flex rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-slate-700 shadow-sm">{option.id === 'custom' ? `${customBounds?.minMinutes}–${customBounds?.maxMinutes} min · choose questions` : `${option.duration} min · ${option.questionCount} questions · admin-set`}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                {mode === 'custom' && customBounds && (
                  <div className="mt-5 max-w-sm rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
                    <label htmlFor="custom-duration" className="mb-2 block text-sm font-extrabold text-slate-800">Your custom time <span className="font-semibold text-slate-500">(minutes)</span></label>
                    <input id="custom-duration" type="number" min={customBounds.minMinutes} max={customBounds.maxMinutes} step={1} value={customDuration} onChange={(event) => setCustomDuration(event.target.value)} className="w-full rounded-xl border border-violet-200 bg-white px-3 py-3 text-slate-950 outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
                    <p className="mt-2 text-xs leading-5 text-slate-500">Choose from {customBounds.minMinutes} to {customBounds.maxMinutes} minutes. The maximum is always 5 minutes below the admin limit.</p>
                  </div>
                )}

                <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.85fr)]">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5">
                    {mode === 'custom' ? (
                      <>
                        <label htmlFor="question-count" className="block text-sm font-extrabold text-slate-900">Choose your question count</label>
                        <p className="mt-1 text-xs text-slate-500">Custom Time lets you set the count within the admin minimum, maximum, course cap, and available pool.</p>
                        {questionBounds ? (
                          <>
                            <div className="mt-4 flex items-center gap-3">
                              <input id="question-count" type="number" min={questionBounds.minExclusive + 1} max={questionBounds.maxInclusive} step={1} value={questionCount} onChange={(event) => setQuestionCount(event.target.value)} className="w-full max-w-[180px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg font-extrabold text-slate-950 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
                              <span className="text-sm font-semibold text-slate-500">questions</span>
                            </div>
                            <p className="mt-2 text-xs text-slate-500">Minimum: more than {questionBounds.minExclusive} · Maximum: {questionBounds.maxInclusive}</p>
                          </>
                        ) : (
                          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">There are not enough questions to exceed the administrator minimum ({selectedAssessment.minimum_questions}). Ask an administrator to update the settings or question bank.</p>
                        )}
                      </>
                    ) : mode === 'exam' || mode === 'test' ? (
                      <>
                        <p className="text-sm font-extrabold text-slate-900">Administrator-set question count</p>
                        <div className="mt-4 flex items-end gap-3">
                          <span className="text-4xl font-black tracking-tight text-indigo-800">{Number.isInteger(effectiveQuestionCount) ? effectiveQuestionCount : '—'}</span>
                          <span className="pb-1 text-sm font-semibold text-slate-500">questions · locked for {selectedMode?.label}</span>
                        </div>
                        <p className="mt-2 text-xs text-slate-500">To choose a different question count, select Custom Time.</p>
                        {!validQuestionCount && <p role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">The preset question count does not fit the current admin limits or question pool. Contact an administrator.</p>}
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-extrabold text-slate-900">Question count</p>
                        <p className="mt-2 text-sm text-slate-500">Choose a mode above to see its admin-fixed count or set a Custom Time count.</p>
                        {!questionBounds && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">There are not enough questions to exceed the administrator minimum ({selectedAssessment.minimum_questions}).</p>}
                      </>
                    )}
                  </div>

                  <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-950 to-slate-950 p-5 text-white shadow-lg shadow-indigo-200/50">
                    <div className="flex items-center gap-2 text-cyan-200"><SparklesIcon /><p className="text-[10px] font-extrabold uppercase tracking-[0.18em]">Your start card</p></div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-white/10 p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-indigo-200">Level</p><p className="mt-1 font-extrabold">{level}</p></div>
                      <div className="rounded-xl bg-white/10 p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-indigo-200">Course</p><p className="mt-1 truncate font-extrabold">{selectedCourse.course_code}</p></div>
                      <div className="rounded-xl bg-white/10 p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-indigo-200">Mode</p><p className="mt-1 truncate font-extrabold">{selectedMode?.label ?? (mode === 'custom' ? 'Custom Time' : 'Choose mode')}</p></div>
                      <div className="rounded-xl bg-white/10 p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-indigo-200">Questions</p><p className="mt-1 font-extrabold">{Number.isInteger(effectiveQuestionCount) ? effectiveQuestionCount : '—'}</p></div>
                    </div>
                    <p className="mt-4 text-xs leading-5 text-indigo-100">Your timer begins only after the server validates and creates your attempt.</p>
                  </div>
                </div>

                {startError && <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{startError}</div>}
                {hasActiveAttempt && <p className="mt-5 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">Resume your active attempt above before starting another one.</p>}
                {!attemptsRemain && <p className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">You have used the allowed attempts for this course.</p>}

                <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                  <button type="button" onClick={() => setCurrentStep(3)} className="rounded-xl px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950">← Back to course</button>
                  <button
                    type="button"
                    onClick={() => void startAssessment()}
                    disabled={starting || !selectedMode || !validQuestionCount || !validDuration || hasActiveAttempt || !attemptsRemain || !questionBounds}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-700 via-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-indigo-200 transition hover:-translate-y-0.5 hover:from-indigo-800 hover:via-violet-700 hover:to-fuchsia-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                  >
                    {starting ? 'Starting assessment…' : 'Start my assessment'} <ArrowRightIcon />
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        <footer className="pb-3 text-center text-xs font-medium text-slate-400">Take a breath, trust your preparation, and do your best.</footer>
      </div>
    </main>
  );
}
