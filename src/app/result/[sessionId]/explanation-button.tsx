'use client';

import { useState } from 'react';

export default function ExplanationButton({
  sessionId,
  questionId,
}: {
  sessionId: string;
  questionId: string;
}) {
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadExplanation() {
    if (loading || explanation) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/test/explanations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, questionId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'Could not load an explanation.');
      }
      if (typeof payload.explanation !== 'string' || !payload.explanation.trim()) {
        throw new Error('The server returned an empty explanation.');
      }
      setExplanation(payload.explanation);
    } catch (loadError: any) {
      setError(loadError?.message || 'Could not load an explanation.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => void loadExplanation()}
        disabled={loading || Boolean(explanation)}
        className="rounded-md border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading
          ? 'Generating explanation…'
          : explanation
            ? 'Explanation ready'
            : 'Explain my answer'}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>
      )}
      {explanation && (
        <div className="mt-3 rounded-md border border-blue-100 bg-blue-50 p-3 text-sm text-slate-700">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-blue-700">
            Tutor explanation
          </div>
          <p className="whitespace-pre-wrap">{explanation}</p>
        </div>
      )}
    </div>
  );
}
