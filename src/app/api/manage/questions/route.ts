import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { questionCreateSchema } from '@/lib/question-validation';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get('course_id');
  let query = getSupabaseAdmin().from('questions').select('*').order('created_at');
  if (courseId) query = query.eq('course_id', courseId);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ questions: data ?? [] });
}

export async function POST(req: Request) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = questionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Invalid question. MCQ questions need A-D options and a correct letter; German questions need a ______ gap and an answer.',
      issues: parsed.error.issues,
    }, { status: 400 });
  }

  const question = parsed.data;
  const { data, error } = await getSupabaseAdmin()
    .from('questions')
    .insert({
      course_id: question.course_id,
      question_type: question.question_type,
      question_text: question.question_text,
      option_a: question.option_a || null,
      option_b: question.option_b || null,
      option_c: question.option_c || null,
      option_d: question.option_d || null,
      correct_option: question.correct_option,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ question: data });
}
