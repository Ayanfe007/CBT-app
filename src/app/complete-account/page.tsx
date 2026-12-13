'use client';

import { useState } from 'react';
import { legacyCompletionRequestSchema, otpPasswordResetSchema } from '@/lib/validators';

export default function CompleteAccountPage() {
  const [stage, setStage] = useState<'legacy' | 'verify'>('legacy');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  async function requestCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsed = legacyCompletionRequestSchema.safeParse({ username, pin, email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check your username, PIN, and email.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/legacy-completion/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not request a code.');
        return;
      }
      setUsername(parsed.data.username);
      setEmail(parsed.data.email);
      setPin('');
      setStage('verify');
      setNotice(payload.message || 'If the details are eligible, a code will be sent.');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function completeAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsed = otpPasswordResetSchema.safeParse({ email, code, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check the code and new password.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/legacy-completion/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not complete the account.');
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
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-2 text-center text-2xl font-bold text-slate-900">Complete your student account</h1>
        <p className="mb-6 text-center text-sm text-slate-600">
          Use the username and six-digit PIN you already have. We’ll verify an email address and let you set a password.
        </p>

        {error && <div role="alert" className="mb-4 rounded border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div role="status" className="mb-4 rounded border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">{notice}</div>}

        {stage === 'legacy' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-slate-700">Username</label>
              <input id="username" autoComplete="username" required maxLength={30} value={username} onChange={(event) => setUsername(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label htmlFor="pin" className="block text-sm font-medium text-slate-700">Existing six-digit PIN</label>
              <input id="pin" type="password" inputMode="numeric" autoComplete="current-password" required maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email address</label>
              <input id="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            <button type="submit" disabled={loading} className="w-full rounded-md bg-blue-600 px-4 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {loading ? 'Checking account…' : 'Verify email'}
            </button>
          </form>
        ) : (
          <form onSubmit={completeAccount} className="space-y-4">
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-slate-700">Six-digit email code</label>
              <input id="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 font-mono tracking-widest text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
              <p className="mt-1 text-xs text-slate-500">If eligible, a code was sent to {email}.</p>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">Create password</label>
              <input id="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
              <p className="mt-1 text-xs text-slate-500">At least 12 characters.</p>
            </div>
            <button type="submit" disabled={loading} className="w-full rounded-md bg-blue-600 px-4 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {loading ? 'Completing account…' : 'Complete account'}
            </button>
            <button type="button" disabled={loading} onClick={() => { setStage('legacy'); setCode(''); setPassword(''); setNotice(''); setError(''); }} className="w-full text-sm text-slate-600 hover:underline disabled:opacity-50">Use different account details</button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600"><a href="/login" className="text-blue-700 hover:underline">Back to sign in</a></p>
      </section>
    </main>
  );
}
