'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  savePendingAnswer,
  getPendingAnswers,
  removePendingAnswer,
  clearPendingAnswers,
  cacheSession,
  getCachedSession,
  removeCachedSession,
  type PendingAnswer,
  type SessionCache,
} from '@/lib/idb';
import { isOfflineDisabled } from '@/lib/shutdown';
import {
  FINAL_FIVE_MINUTES_SECONDS,
  isInFinalFiveMinutes,
} from '@/lib/timer-warning';

type OptionLetter = 'A' | 'B' | 'C' | 'D';
type AnswerValue = string | { text: string; seq: number };
type StoredClientAnswer = { letter?: OptionLetter; text?: string; seq: number };

interface Question {
  id: string;
  question_text: string;
  question_type?: 'mcq' | 'german';
  options: Record<OptionLetter, string>;
}

function getAnswerText(value: AnswerValue | undefined): string {
  if (typeof value === 'string') return value;
  return value?.text ?? '';
}

function hasAnswer(value: AnswerValue | undefined): boolean {
  return getAnswerText(value).trim().length > 0;
}

function toStoredClientAnswer(
  value: AnswerValue,
  seq: number,
  questionType?: Question['question_type'],
): StoredClientAnswer {
  if (questionType === 'german') {
    return { text: typeof value === 'string' ? value : value.text, seq };
  }
  const letter = typeof value === 'string' ? value : value.text;
  if (!/^[A-D]$/.test(letter)) return { text: letter, seq };
  return { letter: letter as OptionLetter, seq };
}

function fromPendingAnswer(answer: PendingAnswer): AnswerValue {
  return answer.text !== undefined
    ? { text: answer.text, seq: answer.seq }
    : answer.letter ?? '';
}

interface SessionResponse {
  status: 'active' | 'finished';
  sessionId: string;
  assessmentTitle?: string | null;
  assessmentType?: 'test' | 'exam' | null;
  selectedLevel?: number | null;
  runMode?: 'exam' | 'test' | 'custom' | null;
  selectedDurationMinutes?: number | null;
  selectedQuestionCount?: number | null;
  endsAt: string | null;
  serverNow: string | null;
  questions: Question[];
  questionOrder: string[];
  submittedAt: string | null;
  answers: Record<string, AnswerValue>;
  answerSeqs?: Record<string, number>;
  lastClientSeq?: number;
  pausedSeconds: number;
  resultId?: string | null;
  submitType?: string | null;
}

type TestStatus =
  | 'loading'
  | 'load-failed'
  | 'finished'
  | 'active'
  | 'paused'
  | 'submitting'
  | 'submitted';

const HEARTBEAT_MS = 15_000;
const AUTOSAVE_DEBOUNCE_MS = 2_000;
const REQUEST_TIMEOUT_MS = 15_000;
const SUBMIT_TIMEOUT_MS = 60_000;

export default function TestPage() {
  const { sessionId: rawSessionId } = useParams();
  const sessionId =
    typeof rawSessionId === 'string' ? rawSessionId : rawSessionId?.[0] ?? '';
  const router = useRouter();

  const [status, setStatus] = useState<TestStatus>('loading');
  const [loadError, setLoadError] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [assessmentTitle, setAssessmentTitle] = useState('');
  const [runMode, setRunMode] = useState<SessionResponse['runMode']>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pausedSeconds, setPausedSeconds] = useState(0);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const serverEndsAtRef = useRef<string | null>(null);
  const offsetRef = useRef(0);
  const answersRef = useRef<Record<string, AnswerValue>>({});
  const questionTypesRef = useRef<Record<string, 'mcq' | 'german'>>({});
  const answerSeqRef = useRef<Record<string, number>>({});
  const sequenceRef = useRef(0);
  const isPausedRef = useRef(false);
  const loadedRef = useRef(false);
  const pendingDirtyRef = useRef(false);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncInFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!sessionId || sessionId === 'new') {
      setStatus('load-failed');
      setLoadError('No course specified.');
      return;
    }

    let cancelled = false;

    (async () => {
      let cached: SessionCache | null = null;
      if (!isOfflineDisabled()) {
        try {
          cached = await getCachedSession(sessionId);
        } catch {}
      }

      let serverData: SessionResponse | null = null;
      try {
        const res = await fetch(
          `/api/test/session?sessionId=${sessionId}`,
          { headers: { 'Cache-Control': 'no-store' } }
        );
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            if (!cancelled) {
              setStatus('load-failed');
              setLoadError('Session expired. Please log in again.');
              setTimeout(() => router.push('/login'), 1500);
            }
            return;
          }
          throw new Error(`Server returned ${res.status}`);
        }
        serverData = await res.json();
      } catch (err: any) {
        if (cancelled) return;
        if (cached) {
          setQuestions(cached.questions);
          const pending = await getPendingAnswers(sessionId);
          const restoredAnswers: Record<string, AnswerValue> = {};
          pending.forEach((answer) => {
            restoredAnswers[answer.questionId] = fromPendingAnswer(answer);
          });
          answersRef.current = restoredAnswers;
          answerSeqRef.current = Object.fromEntries(
            pending.map((p) => [p.questionId, p.seq])
          );
          sequenceRef.current = Math.max(
            sequenceRef.current,
            ...pending.map((p) => p.seq),
          );
          setAnswers(restoredAnswers);
          serverEndsAtRef.current = cached.endsAt;
          setStatus('active');
          isPausedRef.current = true;
          setIsPaused(true);
          setSubmitMessage('Running from cached session. Reconnecting to server…');
          startTick();
          startHeartbeat();
          loadedRef.current = true;
          return;
        }
        setStatus('load-failed');
        setLoadError(err.message || 'Could not load your test.');
        return;
      }

      if (cancelled) return;

      if (!serverData) {
        setStatus('load-failed');
        setLoadError('Could not load your test.');
        return;
      }

      if (serverData.status === 'finished' || serverData.submittedAt) {
        setStatus('finished');
        if (serverData.resultId) {
          // The result route is keyed by the test session, not the result row ID.
          router.replace(`/result/${serverData.sessionId}`);
        } else if (serverData.submitType === 'abandoned') {
          router.push('/dashboard');
        } else {
          router.replace(`/result/${serverData.sessionId}`);
        }
        return;
      }

      if (!serverData.questions || serverData.questions.length === 0) {
        setStatus('load-failed');
        setLoadError('No questions found for this session. Please contact your admin.');
        return;
      }

      setAssessmentTitle(serverData.assessmentTitle ?? '');
      setRunMode(serverData.runMode ?? null);
      const loadedAnswers = serverData.answers || {};
      answersRef.current = loadedAnswers;
      answerSeqRef.current = serverData.answerSeqs || {};
      sequenceRef.current = Math.max(
        sequenceRef.current,
        serverData.lastClientSeq ?? 0,
        ...Object.values(answerSeqRef.current),
      );
      loadedRef.current = true;
      questionTypesRef.current = Object.fromEntries(
        serverData.questions.map((question) => [
          question.id,
          question.question_type ?? 'mcq',
        ]),
      );
      setQuestions(serverData.questions);
      setAnswers(loadedAnswers);
      serverEndsAtRef.current = serverData.endsAt ?? null;
      setPausedSeconds(serverData.pausedSeconds ?? 0);
      if (serverData.endsAt) {
        syncTimer(serverData.endsAt, serverData.serverNow ?? '');
      }
      setStatus('active');

      if (!isOfflineDisabled() && serverData.endsAt) {
        void cacheSession({
          sessionId: serverData.sessionId,
          endsAt: serverData.endsAt,
          questions: serverData.questions,
        });
      }

      startHeartbeat();
      startTick();
    })();

    return () => {
      cancelled = true;
      stopHeartbeat();
      stopTick();
    };
  }, [sessionId, router]);

  useEffect(() => {
    const onOnline = () => {
      isPausedRef.current = false;
      setIsPaused(false);
      setSubmitMessage('');
      void syncPendingAnswers();
      startHeartbeat();
    };
    const onOffline = () => {
      if (status === 'active') {
        isPausedRef.current = true;
        setIsPaused(true);
        setSubmitMessage(
          'Connection lost. Your timer is paused and your answers are saved. Reconnect to continue.'
        );
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [status]);

  const syncTimer = useCallback((endsAt: string, serverNow?: string) => {
    serverEndsAtRef.current = endsAt;
    if (serverNow) {
      offsetRef.current = new Date(serverNow).getTime() - Date.now();
    }
  }, []);

  const computeRemaining = useCallback((): number => {
    if (!serverEndsAtRef.current) return 0;
    const ends = new Date(serverEndsAtRef.current).getTime();
    if (Number.isNaN(ends)) return 0;
    const serverNow = Date.now() + offsetRef.current;
    const rem = Math.floor((ends - serverNow) / 1000);
    return Math.max(0, rem);
  }, []);

  async function doHeartbeat() {
    if (!sessionId || sessionId === 'new') return;
    try {
      const res = await fetchWithTimeout('/api/test/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, clientSeq: sequenceRef.current }),
      });
      if (!res.ok) return;
      const json = await res.json();
      offsetRef.current = new Date(json.serverNow).getTime() - Date.now();
      serverEndsAtRef.current = json.endsAt ?? null;
      isPausedRef.current = false;
      setIsPaused(false);
      setSubmitMessage('');
      setPausedSeconds(json.pausedSeconds ?? 0);
      if (json.allowanceExhausted) {
        setSubmitMessage('Pause allowance used up — the clock now runs normally.');
      }
    } catch {
      // Network failure — handled by offline event
    }
  }

  function startHeartbeat() {
    if (isOfflineDisabled()) return;
    stopHeartbeat();
    heartbeatTimerRef.current = setInterval(doHeartbeat, HEARTBEAT_MS);
    void doHeartbeat();
  }
  function stopHeartbeat() {
    if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
    heartbeatTimerRef.current = null;
  }

  function startTick() {
    stopTick();
    tickTimerRef.current = setInterval(() => {
      if (isPausedRef.current) return;
      const rem = computeRemaining();
      setTimeRemaining(rem);
      if (rem <= 0) {
        stopTick();
        void autoSubmit();
      }
    }, 1000);
    setTimeRemaining(computeRemaining());
  }
  function stopTick() {
    if (tickTimerRef.current) clearInterval(tickTimerRef.current);
    tickTimerRef.current = null;
  }

  function markDirty() {
    pendingDirtyRef.current = true;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      void syncPendingAnswers();
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  async function syncPendingAnswers() {
    if (!sessionId || sessionId === 'new') return;
    if (syncInFlightRef.current) {
      pendingDirtyRef.current = true;
      return;
    }

    pendingDirtyRef.current = false;
    const task = (async () => {
      const pending = await getPendingAnswers(sessionId);
      const latestByQuestion: Record<string, StoredClientAnswer> = {};
      pending.forEach((answer) => {
        const cur = latestByQuestion[answer.questionId];
        if (!cur || answer.seq > cur.seq) {
          latestByQuestion[answer.questionId] = {
            ...toStoredClientAnswer(
              fromPendingAnswer(answer),
              answer.seq,
              questionTypesRef.current[answer.questionId],
            ),
            seq: answer.seq,
          };
        }
      });

      Object.entries(answersRef.current).forEach(([qId, value]) => {
        const answerSeq = answerSeqRef.current[qId] ?? sequenceRef.current;
        const current = latestByQuestion[qId];
        if (!current || answerSeq > current.seq) {
          latestByQuestion[qId] = toStoredClientAnswer(
            value,
            answerSeq,
            questionTypesRef.current[qId],
          );
        }
      });

      if (Object.keys(latestByQuestion).length === 0) return;
      const clientSeq = Math.max(
        sequenceRef.current,
        ...Object.values(latestByQuestion).map((answer) => answer.seq),
      );
      sequenceRef.current = clientSeq;

      try {
        const res = await fetchWithTimeout('/api/test/answers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, answers: latestByQuestion, clientSeq }),
        });
        if (res.ok) {
          pending.forEach((p) => void removePendingAnswer(p.id));
          Object.keys(latestByQuestion).forEach((qId) => {
            void removePendingAnswer(`${sessionId}:${qId}`);
          });
        }
      } catch {
        // The client state remains authoritative for submit; IndexedDB remains the backup.
      }
    })();

    syncInFlightRef.current = task;
    try {
      await task;
    } finally {
      syncInFlightRef.current = null;
      if (pendingDirtyRef.current) {
        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = setTimeout(() => {
          void syncPendingAnswers();
        }, AUTOSAVE_DEBOUNCE_MS);
      }
    }
  }

  function selectOption(letter: OptionLetter) {
    if (isPausedRef.current || status === 'submitting' || status === 'submitted') return;
    const qId = questions[currentIndex]?.id;
    if (!qId) return;

    const nextAnswers = { ...answersRef.current, [qId]: letter };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);

    sequenceRef.current += 1;
    const answerSeq = sequenceRef.current;
    answerSeqRef.current = { ...answerSeqRef.current, [qId]: answerSeq };
    if (!isOfflineDisabled()) {
      void savePendingAnswer({
        id: `${sessionId}:${qId}`,
        sessionId,
        questionId: qId,
        letter,
        seq: answerSeq,
        ts: Date.now(),
      });
    }
    markDirty();
  }

  function enterText(text: string) {
    if (isPausedRef.current || status === 'submitting' || status === 'submitted') return;
    const question = questions[currentIndex];
    if (!question || question.question_type !== 'german') return;

    const qId = question.id;
    sequenceRef.current += 1;
    const answerSeq = sequenceRef.current;
    const nextAnswers = {
      ...answersRef.current,
      [qId]: { text, seq: answerSeq },
    };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    answerSeqRef.current = { ...answerSeqRef.current, [qId]: answerSeq };

    if (!isOfflineDisabled()) {
      void savePendingAnswer({
        id: `${sessionId}:${qId}`,
        sessionId,
        questionId: qId,
        text,
        seq: answerSeq,
        ts: Date.now(),
      });
    }
    markDirty();
  }

  async function autoSubmit() {
    if (!loadedRef.current) return;
    setStatus('submitting');
    setSubmitMessage('Time is up — submitting your test automatically…');
    await finalSubmit('auto_timeout');
  }

  async function handleManualSubmit() {
    if (status === 'submitting' || status === 'submitted') return;
    const unanswered = questions.filter((q) => !hasAnswer(answersRef.current[q.id])).length;
    if (unanswered > 0) {
      if (
        !window.confirm(
          `You have ${unanswered} unanswered question(s). Submit anyway?`
        )
      )
        return;
    }
    setStatus('submitting');
    setSubmitMessage('Submitting your test, do not close this page…');
    await finalSubmit('manual');
  }

  async function handleCancelTest() {
    if (status === 'submitting' || status === 'submitted') return;
    if (
      !window.confirm(
        'Submit your current answers and return to the dashboard? You cannot restart this attempt.'
      )
    )
      return;
    setStatus('submitting');
    setSubmitMessage('Submitting your answers…');
    await finalSubmit('manual');
    router.push('/dashboard');
  }

  async function finalSubmit(submitType: 'manual' | 'auto_timeout') {
    if (!sessionId || sessionId === 'new') return;

    setIsSubmitting(true);
    const submitDeadline = Date.now() + SUBMIT_TIMEOUT_MS;

    const flatAnswers: Record<string, AnswerValue> = { ...answersRef.current };
    if (!isOfflineDisabled()) {
      const pending = await getPendingAnswers(sessionId);
      pending.forEach((answer) => {
        const knownSeq = answerSeqRef.current[answer.questionId] ?? -1;
        if (answer.seq >= knownSeq) {
          flatAnswers[answer.questionId] = fromPendingAnswer(answer);
          answerSeqRef.current[answer.questionId] = answer.seq;
        }
        sequenceRef.current = Math.max(sequenceRef.current, answer.seq);
      });
    }
    answersRef.current = flatAnswers;
    setAnswers(flatAnswers);

    const trySubmit = async (): Promise<Response | null> => {
      try {
        return await fetchWithTimeout('/api/test/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            answers: flatAnswers,
            clientSeq: sequenceRef.current,
          }),
        });
      } catch {
        return null;
      }
    };

    let lastErr: Error | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = await trySubmit();
      if (!res) {
        lastErr = new Error('Network error. Please check your connection.');
        if (Date.now() > submitDeadline) break;
        await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** attempt, 10_000)));
        continue;
      }

      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        if (!isOfflineDisabled()) {
          await clearPendingAnswers(sessionId).catch(() => {});
          await removeCachedSession(sessionId).catch(() => {});
        }
        setStatus('submitted');
        setSubmitMessage('Submitted. Your test has been graded.');
        stopTick();
        stopHeartbeat();
        setIsSubmitting(false);
        setTimeout(() => {
          router.replace(`/result/${json.graded?.sessionId ?? sessionId}`);
        }, 1500);
        return;
      }

      const errJson = await res.json().catch(() => ({}));
      lastErr = new Error(errJson.error || `Submit failed (${res.status})`);
      break;
    }

    setStatus('active');
    setSubmitError(lastErr?.message || 'Submit failed. Please try again.');
    setSubmitMessage('');
    setIsSubmitting(false);

    if (Date.now() <= submitDeadline) {
      const retry = setInterval(async () => {
        if (Date.now() > submitDeadline) {
          clearInterval(retry);
          return;
        }
        const res = await trySubmit();
        if (res && res.ok) {
          const json = await res.json().catch(() => ({}));
          if (!isOfflineDisabled()) {
            await clearPendingAnswers(sessionId).catch(() => {});
            await removeCachedSession(sessionId).catch(() => {});
          }
          setStatus('submitted');
          setSubmitMessage('Submitted. Your test has been graded.');
          stopTick();
          stopHeartbeat();
          setIsSubmitting(false);
          clearInterval(retry);
          setTimeout(() => {
            router.replace(`/result/${json.graded?.sessionId ?? sessionId}`);
          }, 1500);
        }
      }, 10_000);
    }
  }

  async function fetchWithTimeout(url: string, opts: RequestInit) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal });
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  useEffect(() => {
    const onBeforeUnload = () => {
      if (isOfflineDisabled()) return;
      Object.entries(answersRef.current).forEach(([qId, value]) => {
        sequenceRef.current += 1;
        const answerSeq = sequenceRef.current;
        answerSeqRef.current[qId] = answerSeq;
        const pendingAnswer = toStoredClientAnswer(
          value,
          answerSeq,
          questionTypesRef.current[qId],
        );
        void savePendingAnswer({
          id: `${sessionId}:${qId}`,
          sessionId,
          questionId: qId,
          ...(pendingAnswer.letter ? { letter: pendingAnswer.letter } : {}),
          ...(pendingAnswer.text !== undefined ? { text: pendingAnswer.text } : {}),
          seq: answerSeq,
          ts: Date.now(),
        });
      });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [sessionId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPaused || status === 'submitting' || status === 'submitted') return;
      if (questions[currentIndex]?.question_type !== 'german' && e.key >= '1' && e.key <= '4') {
        const idx = parseInt(e.key) - 1;
        const opt = ['A', 'B', 'C', 'D'][idx] as OptionLetter;
        selectOption(opt);
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setCurrentIndex((i) => (i > 0 ? i - 1 : questions.length - 1));
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setCurrentIndex((i) => (i < questions.length - 1 ? i + 1 : 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [questions, currentIndex, isPaused, status]);

  const mins = Math.floor(timeRemaining / 60);
  const secs = timeRemaining % 60;
  const isCritical = timeRemaining <= FINAL_FIVE_MINUTES_SECONDS;
  const showFiveMinuteWarning =
    status === 'active' && !isPaused && isInFinalFiveMinutes(timeRemaining);
  const timerClassName = isCritical
    ? 'px-4 py-2 rounded-lg font-bold text-red-700 border border-red-300 animate-pulse bg-red-50'
    : 'px-4 py-2 rounded-lg font-bold text-slate-700 border border-slate-300 bg-white';

  const optionClassName = (selected: boolean) =>
    selected
      ? 'w-full text-left px-4 py-3 rounded-lg border text-left bg-blue-100 border-blue-600 text-blue-700 font-semibold'
      : 'w-full text-left px-4 py-3 rounded-lg border text-left bg-white border-slate-300 text-slate-700 hover:bg-slate-50';

  const gridButtonClassName = (
    currentq: boolean,
    answered: boolean
  ) =>
    currentq
      ? 'w-8 h-8 rounded-full text-xs font-semibold bg-blue-600 text-white'
      : answered
      ? 'w-8 h-8 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-300'
      : 'w-8 h-8 rounded-full text-xs font-semibold bg-white border border-slate-300 text-slate-600 hover:bg-slate-50';

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 p-4">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-lg font-bold text-slate-900">Loading test…</h1>
            <div className="px-4 py-2 rounded-lg bg-slate-200 text-slate-700 font-bold">
              --:--
            </div>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm mb-6">
            <div className="h-8 bg-slate-200 rounded w-full mb-4"></div>
            <div className="h-4 bg-slate-200 rounded w-3/4"></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-slate-200 rounded"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'load-failed') {
    return (
      <div className="min-h-screen bg-slate-50 p-4 flex items-center justify-center">
        <div className="max-w-md bg-white rounded-lg border border-slate-200 p-6 shadow-sm text-center">
          <h2 className="text-xl font-bold text-slate-900 mb-2">
            Could not load your test
          </h2>
          <p className="text-slate-600 mb-4">{loadError}</p>
          <button
            onClick={() => {
              setStatus('loading');
              setLoadError('');
              router.refresh();
            }}
            className="px-4 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700"
          >
            Retry
          </button>
          <button
            onClick={() => router.push('/dashboard')}
            className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 ml-2"
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  if (status === 'finished') {
    return (
      <div className="min-h-screen bg-slate-50 p-4 flex items-center justify-center">
        <div className="max-w-md bg-white rounded-lg border border-slate-200 p-6 shadow-sm text-center">
          <h2 className="text-xl font-bold text-slate-900 mb-2">Test Finished</h2>
          <p className="text-slate-600 mb-4">
            This test has already been submitted or has expired. You cannot continue.
          </p>
          <button
            onClick={() => router.push('/dashboard')}
            className="px-4 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700"
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  if (status === 'submitted') {
    return (
      <div className="min-h-screen bg-slate-50 p-4 flex items-center justify-center">
        <div className="max-w-md bg-white rounded-lg border border-slate-200 p-6 shadow-sm text-center">
          <h2 className="text-xl font-bold text-slate-900 mb-2">Submitted</h2>
          <p className="text-slate-600">{submitMessage}</p>
        </div>
      </div>
    );
  }

  const current = questions[currentIndex];
  const isAnswered = !!current?.id && hasAnswer(answers[current.id]);

  return (
    <div className="min-h-screen bg-slate-50 p-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {assessmentTitle || 'Assessment in Progress'}
            </h1>
            <p className="text-sm text-slate-600">
              {runMode && `${runMode === 'exam' ? 'Exam Mode' : runMode === 'test' ? 'Test Mode' : 'Custom Time'} · `}
              Question {currentIndex + 1} of {questions.length}
            </p>
          </div>
          <div className={timerClassName}>
            {mins.toString().padStart(2, '0')}:{secs
              .toString()
              .padStart(2, '0')}
          </div>
        </div>

        {showFiveMinuteWarning && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
          >
            <span className="font-semibold">Five minutes or less remain.</span>{' '}
            Keep working and submit before the timer reaches zero.
          </div>
        )}

        {submitMessage && (
          <div className="mb-4 p-3 rounded bg-blue-50 text-blue-700 text-sm border border-blue-100">
            {submitMessage}
          </div>
        )}

        {submitError && (
          <div className="mb-4 p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
            {submitError}
            <button
              onClick={() => {
                setSubmitError('');
                setStatus('submitting');
                setSubmitMessage('Retrying submit…');
                finalSubmit('manual');
              }}
              className="ml-3 text-xs underline hover:text-red-900"
            >
              Retry
            </button>
          </div>
        )}

        {isPaused && status === 'active' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/90 backdrop-blur-sm">
            <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl text-center">
              <div className="text-yellow-500 text-4xl mb-4">⚠️</div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">
                Connection Lost
              </h2>
              <p className="text-slate-600 mb-4">
                Your timer is paused and your answers are saved. Answering is locked until the connection returns.
              </p>
              <p className="text-sm text-slate-500 mb-4">
                Pause time used: {Math.floor(pausedSeconds / 60)}m{' '}
                {pausedSeconds % 60}s
              </p>
              <p className="text-sm text-slate-400">Reconnecting automatically…</p>
            </div>
          </div>
        )}

        <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm mb-6">
          <div className="text-lg text-slate-800 mb-6 leading-relaxed">
            {currentIndex + 1}.{' '}
            {current?.question_text || 'Loading question…'}
          </div>
          {current?.question_type === 'german' ? (
            <div>
              <label
                htmlFor={`german-answer-${current.id}`}
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Your answer
              </label>
              <textarea
                id={`german-answer-${current.id}`}
                rows={3}
                maxLength={5_000}
                value={getAnswerText(answers[current.id])}
                onChange={(event) => enterText(event.target.value)}
                disabled={isPaused || status === 'submitting'}
                placeholder="Type the missing word or phrase"
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
              />
              <p className="mt-2 text-xs text-slate-500">
                Type the word or phrase that completes the gap.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {current &&
                ['A', 'B', 'C', 'D'].map((letter) => {
                  const selected = answers[current.id] === letter;
                  return (
                    <button
                      key={letter}
                      onClick={() => selectOption(letter as OptionLetter)}
                      disabled={
                        isPaused || status === 'submitting' || !current
                      }
                      className={optionClassName(selected)}
                    >
                      <span className="font-mono font-bold mr-2">{letter}</span>{' '}
                      {current.options[letter as OptionLetter]}
                    </button>
                  );
                })}
            </div>
          )}
        </div>

        <div className="mb-6">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            Question grid (click to jump)
          </p>
          <div className="flex flex-wrap gap-2">
            {questions.map((_, i) => {
              const answered = hasAnswer(answers[questions[i].id]);
              const currentq = i === currentIndex;
              return (
                <button
                  key={i}
                  onClick={() => setCurrentIndex(i)}
                  disabled={isPaused || status === 'submitting'}
                  className={gridButtonClassName(currentq, answered)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <button
            onClick={() =>
              setCurrentIndex((i) => (i > 0 ? i - 1 : questions.length - 1))
            }
            disabled={
              currentIndex === 0 || isPaused || status === 'submitting'
            }
            className="px-5 py-2.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Previous
          </button>

          <button
            onClick={() =>
              setCurrentIndex((i) =>
                i < questions.length - 1 ? i + 1 : 0
              )
            }
            disabled={
              currentIndex === questions.length - 1 ||
              isPaused ||
              status === 'submitting'
            }
            className="px-5 py-2.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Next
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCancelTest}
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              Submit & Exit
            </button>
            <button
              onClick={handleManualSubmit}
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50"
            >
              {isSubmitting ? 'Submitting…' : 'Submit Test'}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-4 text-xs text-slate-500 text-center max-w-3xl mx-auto">
        Keyboard: A–D to select • Arrow keys to navigate • Your answers save automatically
      </div>
    </div>
  );
}
