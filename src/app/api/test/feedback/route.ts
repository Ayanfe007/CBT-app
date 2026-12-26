import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyStudentSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { testFeedbackSchema } from '@/lib/validators';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function notAuthenticated() {
  return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
}

function logFeedbackDatabaseError(action: string, error: {
  code?: string;
  message: string;
  details?: string;
  hint?: string;
}) {
  // Keep Postgres/PostgREST details in server logs; never expose internals to students.
  console.error(`[feedback] ${action} failed:`, {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
  });
}

export async function GET(req: Request) {
  const student = await verifyStudentSession();
  if (!student) return notAuthenticated();

  const rawSessionId = new URL(req.url).searchParams.get('session_id');
  const parsedSessionId = z.string().uuid().safeParse(rawSessionId);
  if (!parsedSessionId.success) {
    return NextResponse.json({ error: 'A valid session_id is required.' }, { status: 400 });
  }
  const sessionId = parsedSessionId.data;

  const { data: session, error: sessionError } = await getSupabaseAdmin()
    .from('test_sessions')
    .select('id, student_id, submitted_at')
    .eq('id', sessionId)
    .maybeSingle();
  if (sessionError) {
    logFeedbackDatabaseError('session lookup', sessionError);
    return NextResponse.json({ error: 'Could not load feedback. Please try again.' }, { status: 503 });
  }
  if (!session || session.student_id !== student.studentId || !session.submitted_at) {
    return NextResponse.json({ error: 'Feedback is unavailable for this session.' }, { status: 404 });
  }

  const { data: feedback, error } = await getSupabaseAdmin()
    .from('test_feedback')
    .select('rating, comment, created_at, updated_at')
    .eq('session_id', sessionId)
    .eq('student_id', student.studentId)
    .maybeSingle();
  if (error) {
    logFeedbackDatabaseError('feedback lookup', error);
    return NextResponse.json({ error: 'Could not load feedback. Please try again.' }, { status: 503 });
  }

  return NextResponse.json({ feedback: feedback ?? null });
}

export async function POST(req: Request) {
  const student = await verifyStudentSession();
  if (!student) return notAuthenticated();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = testFeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid feedback.' }, { status: 400 });
  }

  const { sessionId, rating, comment } = parsed.data;
  const { data: session, error: sessionError } = await getSupabaseAdmin()
    .from('test_sessions')
    .select('id, student_id, course_id, submitted_at')
    .eq('id', sessionId)
    .maybeSingle();
  if (sessionError) {
    logFeedbackDatabaseError('session lookup before save', sessionError);
    return NextResponse.json({ error: 'Could not verify this test session. Please try again.' }, { status: 503 });
  }
  if (!session || session.student_id !== student.studentId || !session.submitted_at) {
    return NextResponse.json({ error: 'Feedback is unavailable for this session.' }, { status: 404 });
  }

  const { data: existing, error: existingError } = await getSupabaseAdmin()
    .from('test_feedback')
    .select('student_id')
    .eq('session_id', sessionId)
    .maybeSingle();
  if (existingError) {
    logFeedbackDatabaseError('existing feedback lookup', existingError);
    return NextResponse.json({ error: 'Could not save feedback. Please try again.' }, { status: 503 });
  }
  if (existing && existing.student_id !== student.studentId) {
    console.error('[feedback] existing record owner does not match the submitted session owner.');
    return NextResponse.json({ error: 'Feedback could not be saved for this session.' }, { status: 409 });
  }

  const { data: feedback, error: saveError } = await getSupabaseAdmin()
    .from('test_feedback')
    .upsert({
      session_id: sessionId,
      student_id: student.studentId,
      course_id: session.course_id,
      rating: rating ?? null,
      comment: comment?.trim() || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'session_id' })
    .select('rating, comment, created_at, updated_at')
    .maybeSingle();

  if (saveError) {
    logFeedbackDatabaseError('save', saveError);
    return NextResponse.json({ error: 'Could not save feedback. Please try again.' }, { status: 503 });
  }
  if (!feedback) return NextResponse.json({ error: 'Feedback could not be saved. Please try again.' }, { status: 503 });

  return NextResponse.json({ ok: true, feedback });
}
