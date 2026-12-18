'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from '@/components/Modal';

interface Course {
  id: string;
  course_code: string;
  title: string;
  duration_minutes: number;
  questions_per_test: number | null;
  is_active: boolean;
}

interface Assessment {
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
  is_legacy_default?: boolean;
  courses?: Course;
}

type FormState = {
  course_id: string;
  title: string;
  assessment_type: 'test' | 'exam';
  is_active: boolean;
  available_from: string;
  available_until: string;
  allow_exam_mode: boolean;
  allow_test_mode: boolean;
  allow_custom_time: boolean;
  exam_mode_duration_minutes: string;
  test_mode_duration_minutes: string;
  exam_mode_question_count: string;
  test_mode_question_count: string;
  max_duration_minutes: string;
  min_custom_duration_minutes: string;
  minimum_questions: string;
  maximum_questions: string;
};

const emptyForm = (courseId = ''): FormState => ({
  course_id: courseId,
  title: '',
  assessment_type: 'test',
  is_active: true,
  available_from: '',
  available_until: '',
  allow_exam_mode: true,
  allow_test_mode: true,
  allow_custom_time: true,
  exam_mode_duration_minutes: '30',
  test_mode_duration_minutes: '30',
  exam_mode_question_count: '1',
  test_mode_question_count: '1',
  max_duration_minutes: '30',
  min_custom_duration_minutes: '1',
  minimum_questions: '0',
  maximum_questions: '',
});

function toLocalInput(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function toIso(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export default function AssessmentsPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState<Assessment | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());

  const courseById = useMemo(() => new Map(courses.map((course) => [course.id, course])), [courses]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [courseResponse, assessmentResponse] = await Promise.all([
        fetch('/api/manage/courses', { headers: { 'Cache-Control': 'no-store' } }),
        fetch('/api/manage/assessments', { headers: { 'Cache-Control': 'no-store' } }),
      ]);
      const [courseJson, assessmentJson] = await Promise.all([
        courseResponse.json().catch(() => ({})),
        assessmentResponse.json().catch(() => ({})),
      ]);
      if (!courseResponse.ok || !assessmentResponse.ok) {
        throw new Error(assessmentJson.error || courseJson.error || 'Could not load assessment settings. Verify migrations 009–011.');
      }
      setCourses(courseJson.courses ?? []);
      setAssessments(assessmentJson.assessments ?? []);
    } catch (loadError: any) {
      setError(loadError.message || 'Could not load assessment settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function openNewForm() {
    const firstCourse = courses[0];
    const base = emptyForm(firstCourse?.id ?? '');
    if (firstCourse) {
      const duration = String(Math.max(1, firstCourse.duration_minutes || 30));
      base.exam_mode_duration_minutes = duration;
      base.test_mode_duration_minutes = duration;
      base.max_duration_minutes = duration;
      base.allow_custom_time = Number(duration) > 5;
      base.maximum_questions = firstCourse.questions_per_test && firstCourse.questions_per_test > 0
        ? String(firstCourse.questions_per_test)
        : '';
      const presetQuestionCount = firstCourse.questions_per_test && firstCourse.questions_per_test > 0
        ? String(firstCourse.questions_per_test)
        : '1';
      base.exam_mode_question_count = presetQuestionCount;
      base.test_mode_question_count = presetQuestionCount;
      base.title = 'New Assessment';
    }
    setEditing(null);
    setForm(base);
    setError('');
    setOpenForm(true);
  }

  function openEditForm(assessment: Assessment) {
    setEditing(assessment);
    setForm({
      course_id: assessment.course_id,
      title: assessment.title,
      assessment_type: assessment.assessment_type,
      is_active: assessment.is_active,
      available_from: toLocalInput(assessment.available_from),
      available_until: toLocalInput(assessment.available_until),
      allow_exam_mode: assessment.allow_exam_mode,
      allow_test_mode: assessment.allow_test_mode,
      allow_custom_time: assessment.allow_custom_time,
      exam_mode_duration_minutes: String(assessment.exam_mode_duration_minutes),
      test_mode_duration_minutes: String(assessment.test_mode_duration_minutes),
      exam_mode_question_count: String(assessment.exam_mode_question_count),
      test_mode_question_count: String(assessment.test_mode_question_count),
      max_duration_minutes: String(assessment.max_duration_minutes),
      min_custom_duration_minutes: String(assessment.min_custom_duration_minutes),
      minimum_questions: String(assessment.minimum_questions),
      maximum_questions: assessment.maximum_questions == null ? '' : String(assessment.maximum_questions),
    });
    setError('');
    setOpenForm(true);
  }

  async function saveAssessment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const body = {
      ...form,
      available_from: toIso(form.available_from),
      available_until: toIso(form.available_until),
      exam_mode_duration_minutes: Number(form.exam_mode_duration_minutes),
      test_mode_duration_minutes: Number(form.test_mode_duration_minutes),
      exam_mode_question_count: Number(form.exam_mode_question_count),
      test_mode_question_count: Number(form.test_mode_question_count),
      max_duration_minutes: Number(form.max_duration_minutes),
      min_custom_duration_minutes: Number(form.min_custom_duration_minutes),
      minimum_questions: Number(form.minimum_questions),
      maximum_questions: form.maximum_questions === '' ? null : Number(form.maximum_questions),
    };

    try {
      const response = await fetch(editing ? `/api/manage/assessments/${editing.id}` : '/api/manage/assessments', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Could not save assessment.');
      setOpenForm(false);
      setEditing(null);
      setToast({ type: 'success', message: editing ? 'Assessment updated.' : 'Assessment created.' });
      window.setTimeout(() => setToast(null), 4000);
      await load();
    } catch (saveError: any) {
      setError(saveError.message || 'Could not save assessment.');
      setToast({ type: 'error', message: saveError.message || 'Could not save assessment.' });
      window.setTimeout(() => setToast(null), 5000);
    } finally {
      setSaving(false);
    }
  }

  async function archiveAssessment(assessment: Assessment) {
    if (!window.confirm(`Archive “${assessment.title}”? Students will no longer be able to start it.`)) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/manage/assessments/${assessment.id}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Could not archive assessment.');
      setToast({ type: 'success', message: 'Assessment archived.' });
      window.setTimeout(() => setToast(null), 4000);
      await load();
    } catch (archiveError: any) {
      setToast({ type: 'error', message: archiveError.message || 'Could not archive assessment.' });
      window.setTimeout(() => setToast(null), 5000);
    } finally {
      setSaving(false);
    }
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function selectFormCourse(courseId: string) {
    const course = courseById.get(courseId);
    const courseCap = course?.questions_per_test && course.questions_per_test > 0
      ? course.questions_per_test
      : null;
    const defaultPresetCount = String(courseCap ?? 1);
    setForm((current) => ({
      ...current,
      course_id: courseId,
      maximum_questions: courseCap == null ? '' : String(courseCap),
      exam_mode_question_count: defaultPresetCount,
      test_mode_question_count: defaultPresetCount,
    }));
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assessment Options</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Create the Test/Exam options students see after choosing a course. Exam/Test time and question counts are fixed here; Custom Time lets students choose within your limits.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          disabled={saving || courses.length === 0}
          className="shrink-0 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Add Assessment
        </button>
      </div>

      {toast && (
        <div role="status" className={`rounded border p-3 text-sm ${toast.type === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {toast.message}
        </div>
      )}
      {error && !openForm && (
        <div role="alert" className="rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading assessment options…</p>
      ) : assessments.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <h2 className="font-semibold text-slate-900">No assessment options yet</h2>
          <p className="mt-2 text-sm text-slate-600">Existing courses receive a “General Test” option after migration 009. You can add more Test or Exam options here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-slate-100 text-xs uppercase text-slate-600">
              <tr>
                <th className="border-b border-slate-200 p-3">Course</th>
                <th className="border-b border-slate-200 p-3">Option</th>
                <th className="border-b border-slate-200 p-3">Type</th>
                <th className="border-b border-slate-200 p-3">Preset modes · time · count</th>
                <th className="border-b border-slate-200 p-3">Question counts</th>
                <th className="border-b border-slate-200 p-3">Availability</th>
                <th className="border-b border-slate-200 p-3">Status</th>
                <th className="border-b border-slate-200 p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {assessments.map((assessment) => {
                const course = assessment.courses ?? courseById.get(assessment.course_id);
                const modes = [
                  assessment.allow_exam_mode ? `Exam ${assessment.exam_mode_duration_minutes}m · ${assessment.exam_mode_question_count}q` : null,
                  assessment.allow_test_mode ? `Test ${assessment.test_mode_duration_minutes}m · ${assessment.test_mode_question_count}q` : null,
                  assessment.allow_custom_time ? `Custom ≤ ${Math.max(0, assessment.max_duration_minutes - 5)}m` : null,
                ].filter(Boolean).join(' · ');
                return (
                  <tr key={assessment.id} className="align-top even:bg-slate-50/70">
                    <td className="border-t border-slate-100 p-3">
                      <div className="font-mono font-semibold text-slate-800">{course?.course_code ?? 'Unknown course'}</div>
                      <div className="text-xs text-slate-500">{course?.title}</div>
                    </td>
                    <td className="border-t border-slate-100 p-3 font-medium text-slate-900">{assessment.title}</td>
                    <td className="border-t border-slate-100 p-3 capitalize">{assessment.assessment_type}</td>
                    <td className="border-t border-slate-100 p-3 text-xs text-slate-600">{modes || 'No modes enabled'}<div className="mt-1">Maximum {assessment.max_duration_minutes}m</div></td>
                    <td className="border-t border-slate-100 p-3 text-xs text-slate-600">
                      <div>Exam: {assessment.exam_mode_question_count} · Test: {assessment.test_mode_question_count}</div>
                      <div className="mt-1 text-[10px] text-slate-500">Custom: more than {assessment.minimum_questions}; up to {assessment.maximum_questions ?? (course?.questions_per_test && course.questions_per_test > 0 ? course.questions_per_test : 'all available')}</div>
                    </td>
                    <td className="border-t border-slate-100 p-3 text-xs text-slate-600">
                      {assessment.available_from ? new Date(assessment.available_from).toLocaleString() : 'Now'}
                      <br />to {assessment.available_until ? new Date(assessment.available_until).toLocaleString() : 'No end date'}
                    </td>
                    <td className="border-t border-slate-100 p-3">
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${assessment.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                        {assessment.is_active ? 'Active' : 'Archived'}
                      </span>
                      {assessment.is_legacy_default && <div className="mt-1 text-[10px] text-slate-500">Migrated default</div>}
                    </td>
                    <td className="border-t border-slate-100 p-3 whitespace-nowrap">
                      <button type="button" onClick={() => openEditForm(assessment)} className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-white">Edit</button>
                      {assessment.is_active && <button type="button" onClick={() => void archiveAssessment(assessment)} disabled={saving} className="ml-2 rounded border border-amber-200 px-2 py-1 text-xs text-amber-700 hover:bg-amber-50 disabled:opacity-50">Archive</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={openForm} onClose={() => setOpenForm(false)} className="max-w-2xl">
        <div className="max-h-[85vh] overflow-y-auto pr-1">
          <h2 className="mb-1 text-lg font-bold text-slate-900">{editing ? 'Edit Assessment Option' : 'Add Assessment Option'}</h2>
          <p className="mb-5 text-xs leading-5 text-slate-500">The question pool comes from the selected course. Exam/Test counts are fixed below; Custom Time students may choose a count strictly above the minimum and within the configured maximum and pool.</p>
          {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          <form onSubmit={saveAssessment} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="assessment-course" className="mb-1 block text-xs font-semibold text-slate-600">Course</label>
                <select id="assessment-course" required value={form.course_id} onChange={(event) => selectFormCourse(event.target.value)} className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="">Select course</option>
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.course_code} — {course.title}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="assessment-type" className="mb-1 block text-xs font-semibold text-slate-600">Assessment type</label>
                <select id="assessment-type" value={form.assessment_type} onChange={(event) => setField('assessment_type', event.target.value as 'test' | 'exam')} className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="test">Test</option><option value="exam">Exam</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="assessment-title" className="mb-1 block text-xs font-semibold text-slate-600">Option title</label>
              <input id="assessment-title" required maxLength={160} value={form.title} onChange={(event) => setField('title', event.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" placeholder="e.g. Mid-semester Test" />
            </div>

            <fieldset className="rounded-lg border border-slate-200 p-4">
              <legend className="px-1 text-xs font-semibold text-slate-700">Student run modes</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  ['allow_exam_mode', 'Exam Mode'],
                  ['allow_test_mode', 'Test Mode'],
                  ['allow_custom_time', 'Custom Time'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={form[key]} onChange={(event) => setField(key, event.target.checked)} />{label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-3">
              <NumberField label="Exam duration (min)" value={form.exam_mode_duration_minutes} onChange={(value) => setField('exam_mode_duration_minutes', value)} min={1} />
              <NumberField label="Test duration (min)" value={form.test_mode_duration_minutes} onChange={(value) => setField('test_mode_duration_minutes', value)} min={1} />
              <NumberField label="Admin maximum duration (min)" value={form.max_duration_minutes} onChange={(value) => setField('max_duration_minutes', value)} min={1} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <NumberField label="Custom-time minimum (min)" value={form.min_custom_duration_minutes} onChange={(value) => setField('min_custom_duration_minutes', value)} min={1} />
              <NumberField label="Question minimum (exclusive)" value={form.minimum_questions} onChange={(value) => setField('minimum_questions', value)} min={0} />
              <NumberField label="Question maximum (blank = course/pool cap)" value={form.maximum_questions} onChange={(value) => setField('maximum_questions', value)} min={1} allowBlank />
            </div>
            <div className="grid gap-3 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4 sm:grid-cols-2">
              <NumberField label="Exam Mode fixed question count" value={form.exam_mode_question_count} onChange={(value) => setField('exam_mode_question_count', value)} min={1} />
              <NumberField label="Test Mode fixed question count" value={form.test_mode_question_count} onChange={(value) => setField('test_mode_question_count', value)} min={1} />
              <p className="text-xs leading-5 text-indigo-900 sm:col-span-2">Exam Mode and Test Mode use these locked counts. Only Custom Time lets students choose their own count, within the minimum, maximum, course cap, and question pool.</p>
            </div>
            <p className="-mt-2 text-xs text-slate-500">Custom Time is capped at admin maximum minus five minutes. For example, a 60-minute maximum permits up to 55 minutes.</p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="assessment-from" className="mb-1 block text-xs font-semibold text-slate-600">Available from (optional)</label>
                <input id="assessment-from" type="datetime-local" value={form.available_from} onChange={(event) => setField('available_from', event.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="assessment-until" className="mb-1 block text-xs font-semibold text-slate-600">Available until (optional)</label>
                <input id="assessment-until" type="datetime-local" value={form.available_until} onChange={(event) => setField('available_until', event.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.is_active} onChange={(event) => setField('is_active', event.target.checked)} />Published and available (subject to dates)
            </label>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => setOpenForm(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving || !courses.length} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create assessment'}</button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  allowBlank = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  allowBlank?: boolean;
}) {
  const inputId = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-xs font-semibold text-slate-600">{label}</label>
      <input
        id={inputId}
        type="number"
        min={min}
        step={1}
        required={!allowBlank}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
      />
    </div>
  );
}
