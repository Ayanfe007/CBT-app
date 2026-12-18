'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import PublicAuthLayout from '@/components/public-auth-layout';
import { studentProfileLoginSchema } from '@/lib/validators';

export default function LoginPage() {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    async function checkSession() {
      try {
        const response = await fetch('/api/auth/session/verify', {
          headers: { 'Cache-Control': 'no-store' },
        });
        if (response.ok) {
          window.location.href = '/dashboard';
          return;
        }
      } catch {
        // Fall through to the sign-in form if the session check is unavailable.
      }
      setChecking(false);
    }
    checkSession();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    const formData = new FormData(event.currentTarget);
    const username = String(formData.get('username') || '').trim().toLowerCase();
    const password = String(formData.get('password') || '');
    const parsed = studentProfileLoginSchema.safeParse({ username, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter your username and password.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Invalid username or password.');
        return;
      }
      window.location.assign('/dashboard');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicAuthLayout
      eyebrow="Welcome back"
      title="Student sign in"
      description="Sign in to see your assigned tests and continue your learning journey."
      footer={(
        <p className="text-center text-sm text-slate-600">
          New to Gracious CBT App? <Link href="/signup" className="font-bold text-blue-700 hover:text-indigo-700 hover:underline">Create a student account</Link>
        </p>
      )}
    >
      {checking ? (
        <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center" role="status">
          <span className="h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" />
          <p className="text-sm font-medium text-slate-500">Checking your secure session…</p>
        </div>
      ) : (
        <>
          <div className="mb-5 flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-blue-700 shadow-sm" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3 5 6v5c0 4.5 2.9 7.6 7 10 4.1-2.4 7-5.5 7-10V6l-7-3Z" /><path d="M9 12h6m-3-3v6" /></svg>
            </span>
            <span>
              <span className="block text-sm font-bold text-slate-800">Student portal</span>
              <span className="mt-0.5 block text-xs text-slate-500">Use the username or email and password you registered.</span>
            </span>
          </div>

          {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="username" className="block text-sm font-semibold text-slate-700">Username or email</label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex w-11 items-center justify-center text-slate-400" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20v-1a7.5 7.5 0 0 1 15 0v1" /></svg>
                </span>
                <input id="username" name="username" type="text" required maxLength={254} autoComplete="username" placeholder="Enter username or email" className="block w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-4 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
              </div>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-slate-700">Password</label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex w-11 items-center justify-center text-slate-400" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" /></svg>
                </span>
                <input id="password" name="password" type={showPassword ? 'text' : 'password'} required maxLength={128} autoComplete="current-password" placeholder="Enter your password" className="block w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 pr-20 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-2 my-auto h-9 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <Link href="/forgot-password" className="text-sm font-semibold text-blue-700 hover:text-indigo-700 hover:underline">Forgot password?</Link>
            </div>

            <button type="submit" disabled={loading} className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-5 py-3.5 font-bold text-white shadow-lg shadow-blue-200 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? 'Signing in…' : 'Sign in to Gracious CBT'}
              {!loading && <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>}
            </button>
          </form>

          <p className="mt-5 text-center text-xs leading-5 text-slate-500">
            Need help with an existing student account? <Link href="/complete-account" className="font-semibold text-blue-700 hover:underline">Complete account setup</Link>
          </p>
        </>
      )}
    </PublicAuthLayout>
  );
}
