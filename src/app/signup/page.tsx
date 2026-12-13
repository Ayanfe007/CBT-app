'use client';

import { useState } from 'react';
import { signupRequestSchema, signupVerifySchema } from '@/lib/validators';

export default function SignupPage() {
  const [stage, setStage] = useState<'details' | 'verify'>('details');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  async function requestCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsed = signupRequestSchema.safeParse({ email, username, fullName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check your details.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/signup/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not request a code.');
        return;
      }
      setEmail(parsed.data.email);
      setUsername(parsed.data.username);
      setFullName(parsed.data.fullName);
      setStage('verify');
      setNotice(payload.message || 'If the details are eligible, a code will be sent.');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyAndCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsed = signupVerifySchema.safeParse({ email, username, fullName, code, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check the code and password.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/signup/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not create your account.');
        return;
      }
      window.location.assign('/dashboard');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function resendCode() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const response = await fetch('/api/auth/signup/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, username, fullName }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not resend the code.');
        return;
      }
      setNotice(payload.message || 'If the details are eligible, a new code will be sent.');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-2 text-center text-2xl font-bold text-slate-900">Create student account</h1>
        <p className="mb-6 text-center text-sm text-slate-600">
          Use a username and email you can access. Your email is used to verify the account and reset your password.
        </p>

        {error && <div role="alert" className="mb-4 rounded border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div role="status" className="mb-4 rounded border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">{notice}</div>}

        {stage === 'details' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <div>
              <label htmlFor="fullName" className="block text-sm font-medium text-slate-700">Full name</label>
              <input id="fullName" name="fullName" autoComplete="name" required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-slate-700">Username</label>
              <input id="username" name="username" autoComplete="username" required maxLength={30} value={username} onChange={(event) => setUsername(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
              <p className="mt-1 text-xs text-slate-500">3–30 characters, no spaces. Usernames are case-insensitive.</p>
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email address</label>
              <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            <button type="submit" disabled={loading} className="w-full rounded-md bg-blue-600 px-4 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {loading ? 'Sending code…' : 'Email me a verification code'}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyAndCreate} className="space-y-4">
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-slate-700">Six-digit email code</label>
              <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 font-mono tracking-widest text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
              <p className="mt-1 text-xs text-slate-500">Code sent to {email}. It expires in 10 minutes.</p>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">Create password</label>
              <input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
              <p className="mt-1 text-xs text-slate-500">Use at least 12 characters.</p>
            </div>
            <button type="submit" disabled={loading} className="w-full rounded-md bg-blue-600 px-4 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {loading ? 'Creating account…' : 'Verify and create account'}
            </button>
            <div className="flex items-center justify-between text-sm">
              <button type="button" disabled={loading} onClick={resendCode} className="text-blue-700 hover:underline disabled:opacity-50">Resend code</button>
              <button type="button" disabled={loading} onClick={() => { setStage('details'); setCode(''); setPassword(''); setNotice(''); setError(''); }} className="text-slate-600 hover:underline disabled:opacity-50">Change details</button>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account? <a href="/login" className="font-medium text-blue-700 hover:underline">Sign in</a>
        </p>
      </section>
    </main>
  );
}
