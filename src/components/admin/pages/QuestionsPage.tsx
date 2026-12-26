'use client';

import { useEffect, useState, useCallback } from 'react';
import Modal from '@/components/Modal';
import { Toast } from '@/components/Toast';
import { getQuestionDocumentKind, MAX_QUESTION_DOCUMENT_BYTES } from '@/lib/question-document.shared';

interface Course { id: string; course_code: string; title: string; }
interface Question {
  id: string;
  course_id: string;
  question_text: string;
  question_type?: 'mcq' | 'german';
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
}

export default function QuestionsPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [showParser, setShowParser] = useState(false);
  const [parserText, setParserText] = useState('');
  const [parseDone, setParseDone] = useState(false);
  const [parseValid, setParseValid] = useState<any[]>([]);
  const [parseErrors, setParseErrors] = useState<any[]>([]);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadCourses = useCallback(async () => {
    const res = await fetch('/api/manage/courses', { headers: { 'Cache-Control': 'no-store' } });
    const json = await res.json();
    setCourses(json.courses ?? []);
  }, []);

  const loadQuestions = useCallback(async () => {
    if (!selectedCourseId) return;
    const res = await fetch(`/api/manage/questions?course_id=${selectedCourseId}`, {
      headers: { 'Cache-Control': 'no-store' },
    });
    const json = await res.json();
    setQuestions(json.questions ?? []);
  }, [selectedCourseId]);

  useEffect(() => { loadCourses(); }, [loadCourses]);
  useEffect(() => { loadQuestions(); }, [loadQuestions]);

  async function deleteQuestion(id: string) {
    if (!window.confirm('Delete this question?')) return;
    setSubmitting(true);
    const res = await fetch(`/api/manage/questions/${id}`, { method: 'DELETE' });
    setSubmitting(false);
    if (res.ok) {
      setSelectedQuestionIds((current) => current.filter((selectedId) => selectedId !== id));
      loadQuestions();
      showToast('success', 'Question deleted successfully.');
    } else {
      showToast('error', 'Delete failed.');
    }
  }

  function toggleQuestionSelection(questionId: string) {
    setSelectedQuestionIds((current) => current.includes(questionId)
      ? current.filter((id) => id !== questionId)
      : [...current, questionId]);
  }

  function toggleAllQuestions() {
    setSelectedQuestionIds((current) => current.length === questions.length
      ? []
      : questions.map((question) => question.id));
  }

  async function deleteSelectedQuestions() {
    if (!selectedCourseId || selectedQuestionIds.length === 0) return;
    const count = selectedQuestionIds.length;
    if (!window.confirm(`Permanently delete ${count} selected question(s) from this course? This cannot be undone.`)) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/manage/questions/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course_id: selectedCourseId, question_ids: selectedQuestionIds }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'Could not delete the selected questions.');
      setSelectedQuestionIds([]);
      await loadQuestions();
      showToast('success', `Deleted ${payload.deletedCount ?? count} question(s).`);
    } catch (deleteError: any) {
      showToast('error', deleteError.message || 'Could not delete the selected questions.');
    } finally {
      setSubmitting(false);
    }
  }

  async function editQuestion(id: string) {
    const q = questions.find((x) => x.id === id);
    if (!q) return;
    const newText = window.prompt('Edit question text:', q.question_text);
    if (newText === null || newText.trim() === '') return;
    setSubmitting(true);
    const res = await fetch(`/api/manage/questions/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question_text: newText.trim() }),
    });
    setSubmitting(false);
    if (res.ok) {
      loadQuestions();
      showToast('success', 'Question updated successfully.');
    } else {
      showToast('error', 'Update failed.');
    }
  }

  async function handleParse() {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/manage/questions/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: parserText }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not parse the question text.');
      setParseValid(json.valid ?? []);
      setParseErrors(json.errors ?? []);
      setParseDone(true);
    } catch (parseError: any) {
      setError(parseError.message || 'Could not parse the question text.');
      setParseDone(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDocumentUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    if (!getQuestionDocumentKind(file.name)) {
      const message = 'Choose a Word (.docx) or PDF file.';
      setError(message);
      setParseDone(false);
      showToast('error', message);
      return;
    }
    if (file.size > MAX_QUESTION_DOCUMENT_BYTES) {
      const message = 'Documents must be 4.5 MB or smaller.';
      setError(message);
      setParseDone(false);
      showToast('error', message);
      return;
    }

    setSubmitting(true);
    setError('');
    setParseDone(false);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/manage/questions/parse', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: formData,
      });
      const responseText = await res.text();
      let payload: any = {};
      try {
        payload = responseText ? JSON.parse(responseText) : {};
      } catch {
        // Response bodies can include request-specific information; keep them out of logs.
        console.error('[question-document-upload] server returned a non-JSON response:', {
          status: res.status,
          contentType: res.headers.get('content-type'),
        });
      }
      if (!res.ok) {
        const message = typeof payload.error === 'string'
          ? payload.error
          : `The upload service returned HTTP ${res.status}. Try again; if it continues, share this status with an administrator.`;
        console.error('[question-document-upload] request failed:', {
          status: res.status,
          fileSize: file.size,
          contentType: res.headers.get('content-type'),
        });
        throw new Error(message);
      }
      if (!Array.isArray(payload.valid) || !Array.isArray(payload.errors)) {
        throw new Error('The upload service returned an incomplete preview. Please try again.');
      }
      setParserText(typeof payload.sourceText === 'string' ? payload.sourceText : '');
      setParseValid(payload.valid);
      setParseErrors(payload.errors);
      setParseDone(true);
      showToast('success', `Read “${file.name}”. Review the preview before saving.`);
    } catch (uploadError: unknown) {
      const message = uploadError instanceof Error
        ? uploadError.message
        : 'Could not read the uploaded document.';
      if (uploadError instanceof TypeError && /fetch|network/i.test(uploadError.message)) {
        console.error('[question-document-upload] network request failed:', { fileSize: file.size, error: uploadError.message });
      }
      setError(message);
      showToast('error', message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveParsed() {
    if (!selectedCourseId) { setError('Select a course first.'); return; }
    if (parseValid.length === 0) { setError('There are no valid questions to save.'); return; }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/manage/questions/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_id: selectedCourseId,
          questions: parseValid.map((question) => ({
            question_type: question.question_type ?? 'mcq',
            question_text: question.question_text,
            option_a: question.option_a ?? '',
            option_b: question.option_b ?? '',
            option_c: question.option_c ?? '',
            option_d: question.option_d ?? '',
            correct_option: question.correct_option,
          })),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'Could not save the questions.');

      const savedCount = Number(payload.createdCount) || parseValid.length;
      setParseDone(false);
      setParseValid([]);
      setParseErrors([]);
      setParserText('');
      setShowParser(false);
      setSelectedQuestionIds([]);
      await loadQuestions();
      showToast('success', `Saved ${savedCount} question(s) successfully.`);
    } catch (saveError: any) {
      setError(saveError.message || 'Could not save the questions.');
      showToast('error', saveError.message || 'Could not save the questions.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyGrading() {
    if (!selectedCourseId) { setError('Select a course first.'); return; }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/manage/questions/verify?course_id=${selectedCourseId}`, {
        headers: { 'Cache-Control': 'no-store' },
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', json.error || 'Verify grading failed.');
        return;
      }
      const failed = json.results.filter((r: any) => !r.pass).length;
      if (failed === 0) {
        showToast('success', `Verify grading passed: all ${json.results.length} questions have a correct_option set.`);
      } else {
        showToast('error', `Verify grading failed: ${failed} of ${json.results.length} questions are missing correct_option.`);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Verify grading failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Questions</h1>
        <button
          onClick={() => { setShowParser(true); setParseDone(false); setParserText(''); setParseValid([]); setParseErrors([]); setError(''); }}
          disabled={submitting}
          className={submitting
            ? "px-4 py-2 rounded-md bg-blue-400 text-white cursor-not-allowed"
            : "px-4 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700"}
        >
          {submitting ? 'Submitting...' : '+ Upload / Paste Questions'}
        </button>
      </div>

      <Toast />
      {toast && (
        <div className={`p-3 rounded text-sm font-medium flex items-start gap-3 ${
          toast.type === 'success'
            ? 'bg-green-100 text-green-800 border border-green-200'
            : 'bg-red-100 text-red-800 border border-red-200'
        }`}>
          <span>{toast.type === 'success' ? '✓' : '✕'}</span>
          <span>{toast.message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded text-sm text-red-700 bg-red-50 border border-red-100">{error}</div>
      )}

      <div className="flex gap-4">
        <div className="shrink-0">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Course</label>
          <select
            value={selectedCourseId}
            onChange={(e) => { setSelectedQuestionIds([]); setSelectedCourseId(e.target.value); }}
            className="w-64 border border-slate-300 rounded px-3 py-2 text-sm bg-white"
          >
            <option value="">Select a course</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.course_code} — {c.title}</option>
            ))}
          </select>
        </div>
        {selectedCourseId && (
          <button
            onClick={handleVerifyGrading}
            disabled={submitting}
            className={submitting
              ? "px-4 py-2 rounded-md bg-blue-400 text-white cursor-not-allowed"
              : "px-4 py-2 rounded-md bg-green-600 text-white hover:bg-green-700"}
          >
            {submitting ? 'Verifying...' : 'Verify Grading'}
          </button>
        )}
      </div>

      {!selectedCourseId && (
        <div className="bg-slate-50 p-6 rounded-lg border border-slate-200 text-center">
          <p className="text-slate-600">Select a course to view and manage its questions.</p>
        </div>
      )}

      {selectedCourseId && (
        <div>
          <div className="flex items-center justify-between mb-4 gap-3">
            <h2 className="text-lg font-bold text-slate-900">Questions ({questions.length})</h2>
            <button
              type="button"
              onClick={() => void deleteSelectedQuestions()}
              disabled={submitting || selectedQuestionIds.length === 0}
              className="rounded-md border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Delete selected ({selectedQuestionIds.length})
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-slate-600 text-xs uppercase">
                  <th className="p-3 border border-slate-200">
                    <label className="flex items-center gap-2 normal-case">
                      <input
                        type="checkbox"
                        aria-label="Select all questions in this course"
                        checked={questions.length > 0 && selectedQuestionIds.length === questions.length}
                        onChange={toggleAllQuestions}
                        disabled={submitting || questions.length === 0}
                      />
                      Select
                    </label>
                  </th>
                  <th className="p-3 border border-slate-200">Question</th>
                  <th className="p-3 border border-slate-200">A</th>
                  <th className="p-3 border border-slate-200">B</th>
                  <th className="p-3 border border-slate-200">C</th>
                  <th className="p-3 border border-slate-200">D</th>
                  <th className="p-3 border border-slate-200 text-center">Correct</th>
                  <th className="p-3 border border-slate-200">Actions</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((q) => (
                  <tr key={q.id} className="bg-white">
                    <td className="p-3 border border-slate-200 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Select question ${q.question_text.slice(0, 80)}`}
                        checked={selectedQuestionIds.includes(q.id)}
                        onChange={() => toggleQuestionSelection(q.id)}
                        disabled={submitting}
                      />
                    </td>
                    <td className="p-3 border border-slate-200 text-sm">
                      {q.question_type === 'german' && (
                        <span className="mr-2 rounded bg-purple-100 px-2 py-0.5 text-xs font-semibold text-purple-700">German</span>
                      )}
                      {q.question_text}
                    </td>
                    <td className="p-3 border border-slate-200 text-sm">{q.option_a}</td>
                    <td className="p-3 border border-slate-200 text-sm">{q.option_b}</td>
                    <td className="p-3 border border-slate-200 text-sm">{q.option_c}</td>
                    <td className="p-3 border border-slate-200 text-sm">{q.option_d}</td>
                    <td className="p-3 border border-slate-200 text-sm font-mono text-center">
                      {q.correct_option}
                    </td>
                    <td className="p-3 border border-slate-200">
                      <button
                        onClick={() => editQuestion(q.id)}
                        disabled={submitting}
                        className={`text-xs px-2 py-1 border border-slate-300 rounded text-slate-700 ${
                          submitting ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-100'
                        }`}
                      >
                        Edit
                      </button>
                      {' '}
                      <button
                        onClick={() => deleteQuestion(q.id)}
                        disabled={submitting}
                        className={`text-xs px-2 py-1 border border-red-200 rounded text-red-600 ${
                          submitting ? 'opacity-50 cursor-not-allowed' : 'hover:bg-red-50'
                        }`}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={showParser} onClose={() => setShowParser(false)} className="max-w-2xl">
        <h2 className="text-lg font-bold text-slate-900 mb-4">Upload Questions</h2>
        {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        <p className="text-sm text-slate-600 mb-4">
          Upload one Word document (.docx) or a text-based PDF, or paste question text below. Scanned PDFs need OCR before they can be used.
          Questions use one of these formats:<br />
          <span className="font-mono text-xs">
            1. What is 15 - 7? a. 5 b. 6 c. 7 d. 8 [Ans: D]
          </span><br />
          <span className="font-mono text-xs">
            The brain of the computer is called ______ [Ans: CPU | Central Processing Unit]
          </span><br />
          <span className="font-mono text-xs text-slate-500">
            MCQ needs a number, question text, options A-D, and [Ans: X] with the correct letter. German fill-in needs a ______ gap and [Ans: answer | accepted variant].
          </span>
        </p>
        <div className="mb-4 rounded border border-slate-200 bg-slate-50 p-3">
          <label htmlFor="question-document" className="mb-1 block text-xs font-semibold text-slate-700">Choose a Word document (.docx) or PDF</label>
          <input
            id="question-document"
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pdf,application/pdf"
            disabled={submitting}
            onChange={(event) => void handleDocumentUpload(event)}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-700"
          />
          <p className="mt-1 text-xs text-slate-500">Maximum file size: 4.5 MB. The document is extracted for preview and is not saved as an attachment.</p>
        </div>
        <textarea
          required
          rows={10}
          className="w-full border border-slate-300 rounded px-3 py-2 text-sm font-mono mb-4"
          value={parserText}
          onChange={(e) => { setParserText(e.target.value); setParseDone(false); }}
        />
        <div className="flex gap-2 mb-4">
          <button
            onClick={handleParse}
            disabled={!parserText.trim() || submitting}
            className={`px-4 py-2 rounded-md border border-slate-300 text-slate-700 ${
              submitting ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-50'
            }`}
          >
            {submitting ? 'Processing...' : 'Preview'}
          </button>
          <button
            onClick={() => setShowParser(false)}
            className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>

        {parseDone && (
          <div className="space-y-4">
            <div className="flex gap-4">
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-green-800 mb-2">Valid ({parseValid.length})</h3>
                <div className="max-h-48 overflow-y-auto border border-green-200 rounded bg-green-50 p-2 text-sm">
                  {parseValid.map((q: any, i: number) => (
                    <div key={i} className="mb-2 border-b border-green-100 pb-2">
                      <div className="text-green-800 font-semibold">{q.question_text}</div>
                      {q.question_type === 'german' ? (
                        <div className="text-xs text-slate-600">
                          Type: German · Accepted answers: {q.correct_option}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-600">
                          A: {q.option_a} | B: {q.option_b} | C: {q.option_c} | D: {q.option_d} → Ans: {q.correct_option}
                        </div>
                      )}
                    </div>
                  ))}
                  {parseValid.length === 0 && <span className="text-slate-400">None</span>}
                </div>
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-red-800 mb-2">Errors ({parseErrors.length})</h3>
                <div className="max-h-48 overflow-y-auto border border-red-200 rounded bg-red-50 p-2 text-sm">
                  {parseErrors.map((e: any, i: number) => (
                    <div key={i} className="mb-2 border-b border-red-100 pb-2">
                      <div className="text-red-800 text-xs font-medium">{e.originalText}</div>
                      <div className="text-xs text-red-600 mt-1">{e.reason}</div>
                    </div>
                  ))}
                  {parseErrors.length === 0 && <span className="text-slate-400">None</span>}
                </div>
              </div>
            </div>
            {parseValid.length > 0 && selectedCourseId && (
              <button onClick={handleSaveParsed} disabled={submitting} className={submitting
                ? "px-4 py-2 rounded-md bg-green-400 text-white cursor-not-allowed"
                : "px-4 py-2 rounded-md bg-green-600 text-white hover:bg-green-700"}>
                {submitting ? 'Saving...' : `Save ${parseValid.length} Question(s)`}
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
