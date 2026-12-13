'use client';

import { useEffect, useState } from 'react';
import { profileLoginSchema } from '@/lib/validators';

export default function LoginPage() {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    async function checkSession() {
      try {
        const res = await fetch('/api/auth/session/verify', {
          headers: { 'Cache-Control': 'no-store' },
        });
        if (res.ok) {
          window.location.href = '/dashboard';
          return;
        }
      } catch {
        // ignore, fall through to login form
      }
      setChecking(false);
    }
    checkSession();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const formData = new FormData(e.currentTarget as HTMLFormElement);
    const username = (formData.get('username') as string).trim().toLowerCase();
    const password = formData.get('password') as string;

    // Client-side validation using the same schema as the server.
    const parsed = profileLoginSchema.safeParse({ username, password });
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('. ');
      setError(issues || 'Invalid request.');
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error || 'Invalid username or password.');
        return;
      }

      window.location.href = '/dashboard';
    } catch {
      setError('Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <div className="text-slate-600">Checking session…</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100">
      <div className="w-full max-w-md p-6 bg-white rounded-xl shadow-sm border border-slate-200">
        <h2 className="mb-6 text-2xl font-bold text-slate-900 text-center">Student Login</h2>

        {error && (
          <div className="mb-4 p-3 rounded text-sm text-red-700 bg-red-50 border border-red-100">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="username" className="block text-sm font-medium text-slate-700">
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              required
              autoComplete="username"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              maxLength={128}
              autoComplete="current-password"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-md bg-blue-600 text-white font-semibold disabled:opacity-60 hover:!bg-blue-700"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 space-y-2 text-center text-sm">
          <p><a href="/forgot-password" className="text-blue-700 hover:underline">Forgot password?</a></p>
          <p><a href="/complete-account" className="text-blue-700 hover:underline">Complete an existing student account</a></p>
          <p className="text-slate-500">New student? <a href="/signup" className="text-blue-700 hover:underline">Create an account</a></p>
        </div>
      </div>
    </div>
  );
}
