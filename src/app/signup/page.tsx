'use client';

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import PublicAuthLayout from '@/components/public-auth-layout';
import {
  signupCodeVerifySchema,
  signupCreateSchema,
  signupRequestSchema,
} from '@/lib/validators';

type SignupStage = 'details' | 'code' | 'password';

const emptyCode = () => Array<string>(6).fill('');
const signupSteps = ['Your details', 'Verify email', 'Password'];

export default function SignupPage() {
  const [stage, setStage] = useState<SignupStage>('details');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [codeDigits, setCodeDigits] = useState<string[]>(emptyCode);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const codeInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const code = codeDigits.join('');
  const passwordRequirements = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { label: 'One number', met: /[0-9]/.test(password) },
  ];
  const passwordIsValid = passwordRequirements.every((requirement) => requirement.met);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const activeStep = stage === 'details' ? 0 : stage === 'code' ? 1 : 2;

  useEffect(() => {
    if (stage === 'code') codeInputRefs.current[0]?.focus();
  }, [stage]);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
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
      setCodeDigits(emptyCode());
      setPassword('');
      setConfirmPassword('');
      setStage('code');
      setNotice(payload.message || 'If the details are eligible, a code will be sent.');
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function handleCodeChange(index: number, value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setError('');

    // Supports pasting or mobile one-time-code autofill into a single box.
    if (digits.length > 1) {
      const next = emptyCode();
      digits.split('').forEach((digit, digitIndex) => { next[digitIndex] = digit; });
      setCodeDigits(next);
      codeInputRefs.current[Math.min(digits.length, 5)]?.focus();
      return;
    }

    const next = [...codeDigits];
    next[index] = digits;
    setCodeDigits(next);
    if (digits && index < 5) codeInputRefs.current[index + 1]?.focus();
  }

  function handleCodePaste(event: ClipboardEvent<HTMLInputElement>, currentIndex: number) {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    event.preventDefault();
    const next = emptyCode();
    if (digits.length === 1) {
      next[currentIndex] = digits;
    } else {
      digits.split('').forEach((digit, index) => { next[index] = digit; });
    }
    setCodeDigits(next);
    setError('');
    const focusIndex = digits.length === 1 ? Math.min(currentIndex + 1, 5) : Math.min(digits.length, 5);
    codeInputRefs.current[focusIndex]?.focus();
  }

  function handleCodeKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      codeInputRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < 5) {
      event.preventDefault();
      codeInputRefs.current[index + 1]?.focus();
    } else if (event.key === 'Backspace' && !codeDigits[index] && index > 0) {
      event.preventDefault();
      const next = [...codeDigits];
      next[index - 1] = '';
      setCodeDigits(next);
      codeInputRefs.current[index - 1]?.focus();
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsed = signupCodeVerifySchema.safeParse({ email, username, fullName, code });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter the six-digit verification code.');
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
        setError(payload.error || 'Could not verify the code.');
        return;
      }
      setStage('password');
      setNotice(payload.message || 'Email verified. Now create your password.');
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
      setCodeDigits(emptyCode());
      setNotice(payload.message || 'If the details are eligible, a new code will be sent.');
      codeInputRefs.current[0]?.focus();
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const parsed = signupCreateSchema.safeParse({
      email,
      username,
      fullName,
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check your password and confirmation.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/signup/create', {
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

  function changeDetails() {
    setStage('details');
    setCodeDigits(emptyCode());
    setPassword('');
    setConfirmPassword('');
    setNotice('');
    setError('');
  }

  const stageTitle = stage === 'details'
    ? 'Create your student account'
    : stage === 'code'
      ? 'Verify your email'
      : 'Create your password';
  const stageDescription = stage === 'details'
    ? 'Start with your name and the email address you can access.'
    : stage === 'code'
      ? 'Enter the six-digit code we sent. It expires in 10 minutes.'
      : 'Your email is verified. Set a password to finish signing up.';

  return (
    <PublicAuthLayout
      eyebrow="Student registration"
      title={stageTitle}
      description={stageDescription}
      footer={(
        <p className="text-center text-sm text-slate-600">
          Already have an account? <Link href="/login" className="font-bold text-blue-700 hover:text-indigo-700 hover:underline">Sign in</Link>
        </p>
      )}
    >
      <div role="group" aria-label="Signup progress" className="mb-6 grid grid-cols-3 gap-2">
        {signupSteps.map((step, index) => {
          const isComplete = index < activeStep;
          const isCurrent = index === activeStep;
          return (
            <div key={step} aria-current={isCurrent ? 'step' : undefined} className="text-center">
              <span className={`mx-auto grid h-9 w-9 place-items-center rounded-full text-sm font-bold transition-colors ${isComplete ? 'bg-emerald-100 text-emerald-700' : isCurrent ? 'bg-blue-700 text-white shadow-md shadow-blue-200' : 'bg-slate-100 text-slate-400'}`}>
                {isComplete ? '✓' : index + 1}
              </span>
              <span className={`mt-2 block text-[10px] font-semibold sm:text-xs ${isCurrent ? 'text-blue-800' : isComplete ? 'text-emerald-700' : 'text-slate-400'}`}>
                {step}
              </span>
            </div>
          );
        })}
      </div>

      {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="mb-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">{notice}</div>}

      {stage === 'details' ? (
        <form onSubmit={requestCode} className="space-y-4">
          <div>
            <label htmlFor="fullName" className="block text-sm font-semibold text-slate-700">Full name</label>
            <input id="fullName" name="fullName" autoComplete="name" required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
          </div>
          <div>
            <label htmlFor="username" className="block text-sm font-semibold text-slate-700">Username</label>
            <input id="username" name="username" autoComplete="username" required maxLength={30} value={username} onChange={(event) => setUsername(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
            <p className="mt-1.5 text-xs leading-5 text-slate-500">3–30 characters, no spaces. Usernames are case-insensitive.</p>
          </div>
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-slate-700">Email address</label>
            <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
            <p className="mt-1.5 text-xs leading-5 text-slate-500">We’ll send a one-time code to verify this address.</p>
          </div>
          <button type="submit" disabled={loading} className="group mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-5 py-3.5 font-bold text-white shadow-lg shadow-blue-200 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? 'Sending your code…' : 'Continue to email verification'}
            {!loading && <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>}
          </button>
        </form>
      ) : stage === 'code' ? (
        <form onSubmit={verifyCode} className="space-y-5">
          <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4 sm:p-5">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-blue-700 shadow-sm" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
            </div>
            <h2 className="text-base font-bold text-slate-900">Check your inbox</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">Enter the code sent to <span className="font-semibold text-slate-800">{email}</span>.</p>
            <div className="mt-5">
              <span id="verification-code-label" className="mb-2 block text-sm font-semibold text-slate-700">6-digit verification code</span>
              <div role="group" aria-labelledby="verification-code-label" aria-describedby="verification-code-help" className="flex justify-between gap-1 sm:justify-start sm:gap-2">
                {codeDigits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(element) => { codeInputRefs.current[index] = element; }}
                    aria-label={`Digit ${index + 1} of 6`}
                    aria-invalid={Boolean(error)}
                    type="text"
                    inputMode="numeric"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    pattern="[0-9]*"
                    maxLength={index === 0 ? 6 : 1}
                    value={digit}
                    onChange={(event) => handleCodeChange(index, event.target.value)}
                    onKeyDown={(event) => handleCodeKeyDown(event, index)}
                    onPaste={(event) => handleCodePaste(event, index)}
                    className="h-12 min-w-0 w-9 rounded-xl border border-slate-300 bg-white text-center font-mono text-lg font-bold text-slate-900 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100 sm:w-10"
                  />
                ))}
              </div>
              <p id="verification-code-help" className="mt-3 text-xs text-slate-500">Type a digit to move forward. You can also paste the full code.</p>
            </div>
          </div>

          <button type="submit" disabled={loading || code.length !== 6} className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-600 px-5 py-3.5 font-bold text-white shadow-lg shadow-blue-200 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50">
            {loading ? 'Verifying your email…' : 'Verify email'}
            {!loading && <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>}
          </button>
          <div className="flex items-center justify-between text-sm">
            <button type="button" disabled={loading} onClick={resendCode} className="font-bold text-blue-700 hover:text-indigo-700 hover:underline disabled:opacity-50">Resend code</button>
            <button type="button" disabled={loading} onClick={changeDetails} className="font-medium text-slate-500 hover:text-slate-700 hover:underline disabled:opacity-50">Change details</button>
          </div>
        </form>
      ) : (
        <form onSubmit={createAccount} className="space-y-5">
          <div>
            <label htmlFor="password" className="block text-sm font-semibold text-slate-700">Create password</label>
            <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} aria-describedby="password-requirements" value={password} onChange={(event) => { setPassword(event.target.value); if (error) setError(''); }} className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
          </div>

          <ul id="password-requirements" className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2" aria-label="Password requirements">
            {passwordRequirements.map((requirement) => (
              <li key={requirement.label} className={`flex items-center gap-2 transition-colors ${requirement.met ? 'text-emerald-700' : 'text-slate-500'}`}>
                <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-xs font-bold ${requirement.met ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-transparent'}`}>✓</span>
                {requirement.label}
              </li>
            ))}
          </ul>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-semibold text-slate-700">Confirm password</label>
            <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); if (error) setError(''); }} className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
            {confirmPassword && (
              <p className={`mt-2 flex items-center gap-2 text-sm ${passwordsMatch ? 'text-emerald-700' : 'text-slate-500'}`} role="status">
                <span aria-hidden="true" className={`grid h-5 w-5 place-items-center rounded-full text-xs font-bold ${passwordsMatch ? 'bg-emerald-600 text-white' : 'border border-slate-300 text-transparent'}`}>✓</span>
                {passwordsMatch ? 'Passwords match' : 'Passwords do not match yet'}
              </p>
            )}
          </div>

          <button type="submit" disabled={loading || !passwordIsValid || !passwordsMatch} className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-600 px-5 py-3.5 font-bold text-white shadow-lg shadow-blue-200 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50">
            {loading ? 'Creating your account…' : 'Create student account'}
            {!loading && <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>}
          </button>
          <button type="button" disabled={loading} onClick={changeDetails} className="w-full text-sm font-semibold text-slate-500 hover:text-slate-700 hover:underline disabled:opacity-50">Use different account details</button>
        </form>
      )}
    </PublicAuthLayout>
  );
}
