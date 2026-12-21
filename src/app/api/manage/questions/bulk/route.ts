import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { supabaseAdmin } from '@/lib/supabase/admin';

const questionSchema = z.object({
  question_text: z.string().trim().min(1).max(20_000),
  option_a: z.string().trim().min(1).max(5_000),
  option_b: z.string().trim().min(1).max(5_000),
  option_c: z.string().trim().min(1).max(5_000),
  option_d: z.string().trim().min(1).max(5_000),
  correct_option: z.enum(['A', 'B', 'C', 'D']),
});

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
    return NextResponse.json({ error: 'Invalid question batch. Check that every question has A-D options and a correct answer.' }, { status: 400 });
  }

  const { data: course, error: courseError } = await supabaseAdmin
    .from('courses')
    .select('id')
    .eq('id', parsed.data.course_id)
    .maybeSingle();
  if (courseError || !course) {
    return NextResponse.json({ error: 'Select an existing course.' }, { status: 404 });
  }

  const rows = parsed.data.questions.map((question) => ({
    course_id: parsed.data.course_id,
    ...question,
  }));
  const { data, error } = await supabaseAdmin
    .from('questions')
    .insert(rows)
    .select('id');

  if (error) {
    console.error('[/api/manage/questions/bulk] insert failed:', error.message);
    return NextResponse.json({ error: 'Could not save the question batch. No questions were saved.' }, { status: 400 });
  }
  return NextResponse.json({ createdCount: data?.length ?? rows.length }, { status: 201 });
}
