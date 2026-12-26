import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { questionSchema } from '@/lib/question-validation';

const bulkCreateSchema = z.object({
  course_id: z.string().uuid(),
  questions: z.array(questionSchema).min(1).max(500),
});

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  const parsed = bulkCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Invalid question batch. MCQ questions need A-D options and a correct letter; German questions need a ______ gap and an answer.',
    }, { status: 400 });
  }

  const { data: course, error: courseError } = await getSupabaseAdmin()
    .from('courses')
    .select('id')
    .eq('id', parsed.data.course_id)
    .maybeSingle();
  if (courseError || !course) {
    return NextResponse.json({ error: 'Select an existing course.' }, { status: 404 });
  }

  const rows = parsed.data.questions.map((question) => ({
    course_id: parsed.data.course_id,
    question_type: question.question_type,
    question_text: question.question_text,
    correct_option: question.correct_option,
    option_a: question.option_a?.trim() || null,
    option_b: question.option_b?.trim() || null,
    option_c: question.option_c?.trim() || null,
    option_d: question.option_d?.trim() || null,
  }));

  const { data, error } = await getSupabaseAdmin()
    .from('questions')
    .insert(rows)
    .select('id');

  if (error) {
    console.error('[/api/manage/questions/bulk] insert failed:', error.message);
    return NextResponse.json({ error: 'Could not save the question batch. No questions were saved.' }, { status: 400 });
  }

  return NextResponse.json({ createdCount: data?.length ?? rows.length }, { status: 201 });
}
