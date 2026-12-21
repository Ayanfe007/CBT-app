'use client';

import { useEffect, useState } from 'react';

interface Feedback {
  rating: number | null;
  comment: string | null;
}

export default function FeedbackForm({ sessionId }: { sessionId: string }) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/test/feedback?session_id=${encodeURIComponent(sessionId)}`, {
      headers: { 'Cache-Control': 'no-store' },
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Feedback form is unavailable.');
        return payload;
      })
      .then((payload: { feedback: Feedback | null }) => {
        if (cancelled || !payload.feedback) return;
        setRating(payload.feedback.rating);
        setComment(payload.feedback.comment ?? '');
      })
      .catch((fetchError: unknown) => {
        if (!cancelled) {
          setError(fetchError instanceof Error ? fetchError.message : 'Could not load feedback.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [sessionId]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (rating === null && !comment.trim()) {
      setError('Choose a rating or enter a comment.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/test/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, rating, comment }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not save your feedback.');
        return;
      }
      setNotice('Thank you. Your feedback has been saved.');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 rounded-lg border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="feedback-title">
      <h2 id="feedback-title" className="text-lg font-bold text-slate-900">Share feedback about this test</h2>
      <p className="mt-1 text-sm text-slate-600">Your feedback is linked to this test attempt so the admin can review it.</p>
      {error && <div role="alert" className="mt-4 rounded border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="mt-4 rounded border border-green-100 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}
      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Loading feedback…</p>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-700">How was the test? (optional rating)</legend>
            <div className="flex gap-2" role="radiogroup" aria-label="Test rating from 1 to 5">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  onClick={() => setRating(rating === value ? null : value)}
                  className={`h-10 w-10 rounded border text-sm font-semibold ${rating === value ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                >
                  {value}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`feedback-${sessionId}`} className="mb-1 block text-sm font-medium text-slate-700">Comments (optional)</label>
            <textarea
              id={`feedback-${sessionId}`}
              rows={4}
              maxLength={2000}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="What worked well or could be improved?"
              className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
            />
            <p className="mt-1 text-right text-xs text-slate-500">{comment.length}/2000</p>
          </div>
          <button type="submit" disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save feedback'}
          </button>
        </form>
      )}
    </section>
  );
}
