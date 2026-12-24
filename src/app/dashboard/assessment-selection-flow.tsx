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
  { title: 'Choose your level', shortTitle: 'Level' },
  { title: 'Choose your courses', shortTitle: 'Courses' },
  { title: 'Pick a course', shortTitle: 'Course' },
  { title: 'Set up your assessment', shortTitle: 'Assessment' },
] as const;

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
    <div className="student-flow-heading">
      <p className="caption-4">Step {number} of 4</p>
      <h2 className="heading-5">{title}</h2>
      <p className="body-6">{description}</p>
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
      label: 'Exam',
      description: 'A timed exam using the settings chosen for this course.',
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
      label: 'Practice test',
      description: 'A timed practice session using the settings chosen for this course.',
      duration: selectedAssessment.test_mode_duration_minutes,
      questionCount: selectedAssessment.test_mode_question_count,
    });
  }
  if (selectedAssessment?.allow_custom_time && customBounds) {
    availableModes.push({
      id: 'custom',
      label: 'Custom time',
      description: 'Choose a time and question count that work for you.',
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
    <main className="student-dashboard">
      <div className="student-shell">
        <nav className="student-topbar" aria-label="Student account">
          <a href="/dashboard" className="student-brand" aria-label="Gracious CBT student dashboard">
            <span className="student-brand-copy">
              <span className="title-3 student-brand-name">Gracious CBT</span>
              <span className="caption-5 student-brand-context">Student portal</span>
            </span>
          </a>
          <a href="/api/auth/student/logout" className="button-sm student-signout">Sign out</a>
        </nav>

        <header className="student-welcome">
          <div className="student-welcome-copy">
            <p className="caption-4 student-eyebrow">Student dashboard</p>
            <h1 className="heading-3 student-welcome-title">What would you like to study today?</h1>
            <p className="body-6">
              {level != null && plannedCourseIds.length > 0
                ? `Your ${level} level plan is ready. Choose a course to get started.`
                : 'Start by choosing your level, then add the courses you want to practise.'}
            </p>
          </div>
          <aside className="student-plan-card" aria-label="Your course plan">
            <p className="caption-4">Your plan</p>
            {level != null ? (
              <>
                <p className="title-2 student-plan-level">{level} level</p>
                <p className="body-6 student-plan-count">
                  {plannedCourseIds.length} {plannedCourseIds.length === 1 ? 'course' : 'courses'} selected
                </p>
              </>
            ) : (
              <>
                <p className="title-2 student-plan-level">Not set yet</p>
                <p className="body-6 student-plan-count">Choose a level to make your plan.</p>
              </>
            )}
          </aside>
        </header>

        <p
          role="status"
          aria-live="polite"
          className={`body-6 student-save-status student-save-status--${planSaveStatus === 'saved' && !planHasSaved ? 'idle' : planSaveStatus}`}
        >
          <span className="student-save-dot" aria-hidden="true" />
          <span>
            {planSaveStatus === 'saving'
              ? 'Saving your course plan.'
              : planSaveStatus === 'error'
                ? `The latest change was not saved. ${planSaveError}`
                : planHasSaved
                  ? 'Your plan is saved to your account, so you can pick it up on another device.'
                  : 'Choose a level and courses to save your plan.'}
          </span>
        </p>

        {pastQuestionsUrl && (
          <section className="student-callout student-callout--resource" aria-label="Past questions resource">
            <div className="student-callout-copy">
              <p className="caption-4">Optional study resource</p>
              <h2 className="title-2">Past questions</h2>
              <p className="body-6">Open the shared folder to practise with past questions.</p>
            </div>
            <a href={pastQuestionsUrl} target="_blank" rel="noopener noreferrer" className="button-sm student-button student-button--secondary">
              Open folder
            </a>
          </section>
        )}

        {inProgressCourses.length > 0 && (
          <section className="student-callout student-callout--resume" aria-label="Assessments in progress">
            <div className="student-callout-copy">
              <p className="caption-4">Pick up where you left off</p>
              <h2 className="title-2">You have an assessment in progress</h2>
              <p className="body-6">Your answers and time are saved. Continue when you are ready.</p>
            </div>
            <div className="student-callout-actions">
              {inProgressCourses.map((course) => (
                <a key={course.id} href={`/test/${course.in_progress_session_id}`} className="button-sm student-button student-button--primary">
                  Resume {course.course_code}
                </a>
              ))}
            </div>
          </section>
        )}

        {assessmentLoadError && (
          <div role="alert" className="body-6 student-alert student-alert--warning">
            Assessment options could not be loaded. Ask an administrator to check the setup. {assessmentLoadError}
          </div>
        )}

        <nav aria-label="Assessment setup progress" className="student-stepper">
          <ol className="student-stepper-list">
            {FLOW_STEPS.map((step, index) => {
              const stepNumber = index + 1;
              const completed = stepComplete[index];
              const enabled = canVisitStep(stepNumber);
              return (
                <li key={step.title} className="student-stepper-item">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(stepNumber)}
                    disabled={!enabled}
                    aria-current={currentStep === stepNumber ? 'step' : undefined}
                    className={`student-stepper-button ${completed ? 'is-complete' : ''}`}
                  >
                    <span className="caption-3 student-stepper-index" aria-hidden="true">
                      {stepNumber}
                    </span>
                    <span className="student-stepper-copy">
                      <span className="caption-5">Step {stepNumber}</span>
                      <span className="title-4">{step.shortTitle}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="student-progress" aria-hidden="true">
            <div className="student-progress-fill" style={{ width: `${((currentStep - 1) / 3) * 100}%` }} />
          </div>
        </nav>

        <div className="student-content">
          {activeCourses.length === 0 ? (
            <section className="student-panel student-empty-state">
              <h2 className="heading-5">No open courses right now</h2>
              <p className="body-6">There are no active courses at the moment. Please check again later.</p>
            </section>
          ) : (
            <>
              {currentStep === 1 && (
                <section className="student-panel" aria-label="Choose your level">
                  <StepHeading
                    number={1}
                    title="What level are you in?"
                    description="Choose your year to see the courses available to you."
                  />
                  {levels.length === 0 ? (
                    <div className="body-6 student-alert student-alert--warning">
                      No active courses have a level in the course code. Ask an administrator to check the course list.
                    </div>
                  ) : (
                    <>
                      <div className="student-level-grid">
                        {levels.map((value) => {
                          const count = activeCourses.filter(
                            (course) => getAcademicLevelFromCourseCode(course.course_code) === value,
                          ).length;
                          const selected = level === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => chooseLevel(value)}
                              aria-pressed={selected}
                              className={`student-level-card ${selected ? 'is-selected' : ''}`}
                            >
                              <span className="caption-4">Academic level</span>
                              <span className="heading-5">{value} level</span>
                              <span className="body-6">{count} active {count === 1 ? 'course' : 'courses'}</span>
                            </button>
                          );
                        })}
                      </div>
                      {invalidCodeCount > 0 && (
                        <p className="body-6 student-alert student-alert--warning student-invalid-note">
                          {invalidCodeCount} active {invalidCodeCount === 1 ? 'course does' : 'courses do'} not have a level in the course code, so {invalidCodeCount === 1 ? 'it does' : 'they do'} not appear here.
                        </p>
                      )}
                    </>
                  )}
                </section>
              )}

              {currentStep === 2 && level != null && (
                <section className="student-panel" aria-label="Choose your courses">
                  <StepHeading
                    number={2}
                    title="Which courses are you taking?"
                    description={`Select the ${level} level courses you want in your plan. You can work through them one at a time.`}
                  />

                  {coursesForLevel.length === 0 ? (
                    <div className="body-6 student-alert">No active courses are available at this level.</div>
                  ) : (
                    <>
                      <div className="student-toolbar">
                        <p className="body-5">Courses for {level} level</p>
                        <div className="student-toolbar-actions">
                          <button
                            type="button"
                            onClick={() => updatePlannedCourses(coursesForLevel.map((course) => course.id))}
                            className="button-sm student-button student-button--quiet"
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePlannedCourses([])}
                            disabled={plannedCourseIds.length === 0}
                            className="button-sm student-button student-button--quiet"
                          >
                            Clear
                          </button>
                        </div>
                      </div>

                      <div className="student-course-grid">
                        {coursesForLevel.map((course) => {
                          const selected = plannedCourseIds.includes(course.id);
                          const assessmentCount = assessmentCountByCourse.get(course.id) ?? 0;
                          return (
                            <button
                              key={course.id}
                              type="button"
                              onClick={() => togglePlannedCourse(course.id)}
                              aria-pressed={selected}
                              aria-label={`${selected ? 'Remove' : 'Add'} ${course.course_code} ${course.title} ${selected ? 'from' : 'to'} your course list`}
                              className={`student-course-option ${selected ? 'is-selected' : ''}`}
                            >
                              <span className="student-course-top">
                                <span className="student-course-title-block">
                                  <span className="body-4">{course.course_code}</span>
                                  <span className="body-6">{course.title}</span>
                                </span>
                                <span className="student-course-check" aria-hidden="true" />
                              </span>
                              <span className="student-course-meta caption-5">
                                <span>{questionCounts[course.id] ?? 0} questions</span>
                                <span>{assessmentCount} {assessmentCount === 1 ? 'assessment' : 'assessments'}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="student-panel-actions">
                        <button type="button" onClick={() => setCurrentStep(1)} className="button-sm student-button student-button--quiet">
                          Change level
                        </button>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(3)}
                          disabled={plannedCourseIds.length === 0}
                          className="button-md student-button student-button--primary"
                        >
                          Choose a course
                        </button>
                      </div>
                    </>
                  )}
                </section>
              )}

              {currentStep === 3 && level != null && (
                <section className="student-panel" aria-label="Pick a course">
                  <StepHeading
                    number={3}
                    title="Which course would you like to start with?"
                    description={`Your ${level} level course list is saved. Choose one course, then select an assessment.`}
                  />

                  <div className="student-step-three-actions">
                    <button type="button" onClick={() => setCurrentStep(2)} className="button-sm student-button student-button--secondary">
                      Edit course list
                    </button>
                    <button
                      type="button"
                      onClick={() => { setCourseId(''); resetAttemptConfiguration(); setCurrentStep(1); }}
                      className="button-sm student-button student-button--secondary"
                    >
                      Change level
                    </button>
                  </div>

                  {plannedCourses.length === 0 ? (
                    <div className="body-6 student-alert student-alert--warning">Your course list is empty. Go back and add at least one course.</div>
                  ) : (
                    <div className="student-course-grid">
                      {plannedCourses.map((course) => {
                        const selected = course.id === courseId;
                        const assessmentCount = assessmentCountByCourse.get(course.id) ?? 0;
                        return (
                          <div key={course.id}>
                            <button
                              type="button"
                              onClick={() => chooseCourse(course.id)}
                              aria-pressed={selected}
                              className={`student-course-option ${selected ? 'is-selected' : ''}`}
                            >
                              <span className="student-course-top">
                                <span className="student-course-title-block">
                                  <span className="body-4">{course.course_code}</span>
                                  <span className="body-6">{course.title}</span>
                                </span>
                                {selected && <span className="caption-4 student-selection-label">Selected</span>}
                              </span>
                              <span className="student-course-meta caption-5">
                                <span>{assessmentCount} available {assessmentCount === 1 ? 'assessment' : 'assessments'}</span>
                                <span>Attempts used: {course.attempts_used} of {course.max_attempts}</span>
                              </span>
                            </button>
                            {course.latest_result_session_id && course.show_result_to_student && (
                              <a href={`/result/${course.latest_result_session_id}`} className="caption-4 student-result-link">
                                View your latest result
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedCourse && (
                    <section className="student-assessment-panel" aria-label={`Assessments for ${selectedCourse.course_code}`}>
                      <div className="student-assessment-heading">
                        <div className="student-assessment-heading-copy">
                          <p className="caption-4">For {selectedCourse.course_code}</p>
                          <h3 className="heading-6">Choose an assessment</h3>
                          <p className="body-6">{selectedCourse.title}</p>
                        </div>
                        <span className="caption-4">{courseAssessments.length} available</span>
                      </div>

                      {courseAssessments.length === 0 ? (
                        <div className="body-6 student-alert student-alert--warning">
                          No assessments are available for this course right now.
                        </div>
                      ) : (
                        <div className="student-assessment-grid">
                          {courseAssessments.map((assessment) => {
                            const selected = assessment.id === assessmentId;
                            return (
                              <button
                                key={assessment.id}
                                type="button"
                                onClick={() => chooseAssessment(assessment.id)}
                                aria-pressed={selected}
                                className={`student-assessment-option ${selected ? 'is-selected' : ''}`}
                              >
                                <span className="student-assessment-top">
                                  <span className="body-4 student-type-label">
                                    {assessment.assessment_type === 'exam' ? 'Exam' : 'Practice test'}
                                  </span>
                                  {selected && <span className="caption-4 student-selection-label">Selected</span>}
                                </span>
                                <span className="title-3 student-assessment-title">{assessment.title}</span>
                                <span className="student-assessment-meta caption-5">
                                  <span>{questionCounts[selectedCourse.id] ?? 0} questions in the bank</span>
                                  {assessment.available_until && (
                                    <span>Available until {new Date(assessment.available_until).toLocaleString()}</span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {selectedCourse?.in_progress_session_id && (
                    <p className="body-6 student-alert student-alert--info">
                      You already have an attempt in progress for this course.{' '}
                      <a href={`/test/${selectedCourse.in_progress_session_id}`} className="student-inline-link">Resume it here.</a>
                    </p>
                  )}
                  {selectedCourse && selectedCourse.attempts_used >= selectedCourse.max_attempts && (
                    <p className="body-6 student-alert student-alert--warning">
                      You have used the allowed attempts for this course. You can review the setup, but cannot start another attempt.
                    </p>
                  )}

                  <div className="student-panel-actions">
                    <button type="button" onClick={() => setCurrentStep(2)} className="button-sm student-button student-button--quiet">
                      Back to your course list
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(4)}
                      disabled={!selectedCourse || !selectedAssessment}
                      className="button-md student-button student-button--primary"
                    >
                      Continue
                    </button>
                  </div>
                </section>
              )}

              {currentStep === 4 && selectedAssessment && selectedCourse && level != null && (
                <section className="student-panel" aria-label="Set up your assessment">
                  <StepHeading
                    number={4}
                    title="Set up your assessment"
                    description="Choose how you would like to take it. You can review your choices before you begin."
                  />

                  <div className="student-selection-summary">
                    <div className="student-selection-summary-copy">
                      <p className="caption-4">Your assessment</p>
                      <p className="title-3">{selectedCourse.course_code} · {selectedAssessment.title}</p>
                      <p className="body-6">{selectedCourse.title}</p>
                    </div>
                    <button type="button" onClick={() => setCurrentStep(3)} className="button-sm student-button student-button--quiet">
                      Change
                    </button>
                  </div>

                  {availableModes.length === 0 ? (
                    <div className="body-6 student-alert student-alert--warning">
                      No valid ways to take this assessment are set up. Ask an administrator for help.
                    </div>
                  ) : (
                    <fieldset className="student-mode-fieldset">
                      <legend className="body-4">Choose a format</legend>
                      <p className="body-6 student-mode-intro">
                        Exam and practice settings are chosen by your administrator. Custom time lets you choose within the limits shown.
                      </p>
                      <div className="student-mode-grid">
                        {availableModes.map((option) => {
                          const selected = mode === option.id;
                          return (
                            <label key={option.id} className={`student-mode-option ${selected ? 'is-selected' : ''}`}>
                              <input
                                type="radio"
                                name="run-mode"
                                value={option.id}
                                checked={selected}
                                onChange={() => setMode(option.id)}
                              />
                              <span className="student-mode-copy">
                                <span className="title-3">{option.label}</span>
                                <span className="body-6">{option.description}</span>
                                <span className="caption-4">
                                  {option.id === 'custom'
                                    ? `${customBounds?.minMinutes} to ${customBounds?.maxMinutes} minutes. Choose your questions.`
                                    : `${option.duration} minutes · ${option.questionCount} questions`}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  )}

                  <div className="student-assessment-config-grid">
                    <div className="student-form-block">
                      {mode === 'custom' && customBounds && (
                        <div>
                          <label htmlFor="custom-duration" className="body-4 student-form-label">
                            Your time in minutes
                          </label>
                          <input
                            id="custom-duration"
                            type="number"
                            min={customBounds.minMinutes}
                            max={customBounds.maxMinutes}
                            step={1}
                            value={customDuration}
                            onChange={(event) => setCustomDuration(event.target.value)}
                            className="student-input"
                          />
                          <p className="caption-5 student-field-help">
                            Choose between {customBounds.minMinutes} and {customBounds.maxMinutes} minutes.
                          </p>
                        </div>
                      )}

                      {mode === 'custom' ? (
                        <>
                          <label htmlFor="question-count" className="body-4 student-form-label student-question-label">
                            Number of questions
                          </label>
                          <p className="body-6 student-field-help">
                            Choose within the administrator limit and available question bank.
                          </p>
                          {questionBounds ? (
                            <div className="student-question-count">
                              <input
                                id="question-count"
                                type="number"
                                min={questionBounds.minExclusive + 1}
                                max={questionBounds.maxInclusive}
                                step={1}
                                value={questionCount}
                                onChange={(event) => setQuestionCount(event.target.value)}
                                className="student-input"
                              />
                              <span className="body-6">questions</span>
                            </div>
                          ) : (
                            <p role="alert" className="body-6 student-alert student-alert--warning">
                              There are not enough questions to meet the minimum of {selectedAssessment.minimum_questions}. Ask an administrator to check the settings or question bank.
                            </p>
                          )}
                          {questionBounds && (
                            <p className="caption-5 student-field-help">
                              Choose more than {questionBounds.minExclusive} and no more than {questionBounds.maxInclusive}.
                            </p>
                          )}
                        </>
                      ) : mode === 'exam' || mode === 'test' ? (
                        <>
                          <p className="body-4">Question count</p>
                          <div className="student-fixed-count">
                            <span className="heading-4">{Number.isInteger(effectiveQuestionCount) ? effectiveQuestionCount : '—'}</span>
                            <span className="body-6">questions</span>
                          </div>
                          <p className="body-6 student-field-help">This count is set for this assessment.</p>
                          {!validQuestionCount && (
                            <p role="alert" className="body-6 student-alert student-alert--warning">
                              The set question count does not fit the current limits or question bank. Ask an administrator for help.
                            </p>
                          )}
                        </>
                      ) : (
                        <>
                          <p className="body-4">Question count</p>
                          <p className="body-6 student-field-help">Choose a format above to see the question count.</p>
                          {!questionBounds && (
                            <p className="body-6 student-alert student-alert--warning">
                              There are not enough questions to meet the minimum of {selectedAssessment.minimum_questions}.
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <aside className="student-form-block" aria-label="Assessment summary">
                      <p className="title-3">Session details</p>
                      <div className="student-session-grid">
                        <div className="student-session-cell">
                          <span className="caption-4">Level</span>
                          <span className="title-3">{level}</span>
                        </div>
                        <div className="student-session-cell">
                          <span className="caption-4">Course</span>
                          <span className="title-3">{selectedCourse.course_code}</span>
                        </div>
                        <div className="student-session-cell">
                          <span className="caption-4">Format</span>
                          <span className="title-3">{selectedMode?.label ?? (mode === 'custom' ? 'Custom time' : 'Choose a format')}</span>
                        </div>
                        <div className="student-session-cell">
                          <span className="caption-4">Questions</span>
                          <span className="title-3">{Number.isInteger(effectiveQuestionCount) ? effectiveQuestionCount : 'Not set'}</span>
                        </div>
                      </div>
                      <p className="body-6 student-session-note">Your timer starts when the assessment opens.</p>
                    </aside>
                  </div>

                  {startError && (
                    <div role="alert" className="body-6 student-alert student-alert--error">{startError}</div>
                  )}
                  {hasActiveAttempt && (
                    <p className="body-6 student-alert student-alert--info">Resume your current attempt before starting another one.</p>
                  )}
                  {!attemptsRemain && (
                    <p className="body-6 student-alert student-alert--warning">You have used the allowed attempts for this course.</p>
                  )}

                  <div className="student-panel-actions">
                    <button type="button" onClick={() => setCurrentStep(3)} className="button-sm student-button student-button--quiet">
                      Back to course
                    </button>
                    <button
                      type="button"
                      onClick={() => void startAssessment()}
                      disabled={starting || !selectedMode || !validQuestionCount || !validDuration || hasActiveAttempt || !attemptsRemain || !questionBounds}
                      className="button-md student-button student-button--primary"
                    >
                      {starting ? 'Starting assessment…' : 'Start my assessment'}
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <footer className="caption-5 student-footer">You can review your choices before an assessment starts.</footer>
      </div>
    </main>
  );
}
