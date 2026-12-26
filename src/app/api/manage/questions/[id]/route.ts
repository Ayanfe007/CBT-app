import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { questionSchema, questionUpdateSchema } from '@/lib/question-validation';

export const runtime = 'nodejs';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = questionUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid question update.' }, { status: 400 });
  }

  const { data: existing, error: existingError } = await getSupabaseAdmin()
    .from('questions')
    .select('id, course_id, question_type, question_text, option_a, option_b, option_c, option_d, correct_option')
    .eq('id', id)
    .maybeSingle();
  if (existingError || !existing) {
    return NextResponse.json({ error: 'Question not found.' }, { status: 404 });
  }

  // Validate the complete resulting row, not just the changed field. This keeps
  // a German edit from removing its gap marker or an MCQ edit from losing A-D.
  const candidate = {
    ...existing,
    question_type: existing.question_type ?? 'mcq',
    ...parsed.data,
  };
  const validated = questionSchema.safeParse(candidate);
  if (!validated.success) {
    return NextResponse.json({
      error: 'Invalid question. MCQ questions need A-D options and a correct letter; German questions need a ______ gap and an answer.',
      issues: validated.error.issues,
    }, { status: 400 });
  }

  const update: Record<string, unknown> = { ...parsed.data };
  for (const field of ['option_a', 'option_b', 'option_c', 'option_d'] as const) {
    if (field in update) {
      update[field] = typeof update[field] === 'string' ? update[field].trim() || null : null;
    }
  }
  if (typeof update.question_text === 'string') update.question_text = update.question_text.trim();
  if (typeof update.correct_option === 'string') update.correct_option = update.correct_option.trim();

  const { data, error } = await getSupabaseAdmin()
    .from('questions')
    .update(update)
    .eq('id', id)
    .select()
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Question not found or could not be updated.' }, { status: 400 });
  }

  // Cached explanations are tied to the question text and answer specification.
  const { error: cacheError } = await getSupabaseAdmin()
    .from('question_explanations')
    .delete()
    .eq('question_id', id);
  if (cacheError) {
    console.error('[/api/manage/questions/[id]] cache invalidation failed:', cacheError.message);
  }

  return NextResponse.json({ question: data });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }
  const { id } = await params;
  const { error } = await getSupabaseAdmin().from('questions').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
