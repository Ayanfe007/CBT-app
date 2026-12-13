import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyStudentSession } from '@/lib/auth/verify';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { testFeedbackSchema } from '@/lib/validators';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function notAuthenticated() {
  return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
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

  const { data: session, error: sessionError } = await supabaseAdmin
    .from('test_sessions')
    .select('id, student_id, submitted_at')
    .eq('id', sessionId)
    .maybeSingle();
  if (sessionError) return NextResponse.json({ error: 'Could not load feedback.' }, { status: 503 });
  if (!session || session.student_id !== student.studentId || !session.submitted_at) {
    return NextResponse.json({ error: 'Feedback is unavailable for this session.' }, { status: 404 });
  }

  const { data: feedback, error } = await supabaseAdmin
    .from('test_feedback')
    .select('rating, comment, created_at, updated_at')
    .eq('session_id', sessionId)
    .eq('student_id', student.studentId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not load feedback.' }, { status: 503 });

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
  const { data, error } = await supabaseAdmin.rpc('save_test_feedback', {
    p_session_id: sessionId,
    p_student_id: student.studentId,
    p_rating: rating ?? null,
    p_comment: comment ?? null,
  });
  if (error) {
    return NextResponse.json({ error: 'Feedback is unavailable for this session.' }, { status: 400 });
  }

  const feedback = Array.isArray(data) ? data[0] : null;
  if (!feedback) return NextResponse.json({ error: 'Feedback could not be saved.' }, { status: 503 });
  return NextResponse.json({ ok: true, feedback });
}
