import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const bulkDeleteSchema = z.object({
  course_id: z.string().uuid(),
  question_ids: z.array(z.string().uuid()).min(1).max(1000).refine(
    (ids) => new Set(ids).size === ids.length,
    'Question IDs must be unique.',
  ),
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

  const parsed = bulkDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Select between 1 and 1,000 unique questions.' }, { status: 400 });
  }
  const { course_id: courseId, question_ids: questionIds } = parsed.data;

  const { data: ownedQuestions, error: lookupError } = await getSupabaseAdmin()
    .from('questions')
    .select('id')
    .eq('course_id', courseId)
    .in('id', questionIds);
  if (lookupError) {
    console.error('[/api/manage/questions/bulk-delete] lookup failed:', lookupError.message);
    return NextResponse.json({ error: 'Could not verify the selected questions.' }, { status: 400 });
  }
  if ((ownedQuestions?.length ?? 0) !== questionIds.length) {
    return NextResponse.json({ error: 'One or more selected questions do not belong to this course. Nothing was deleted.' }, { status: 400 });
  }

  const { data: deletedQuestions, error: deleteError } = await getSupabaseAdmin()
    .from('questions')
    .delete()
    .eq('course_id', courseId)
    .in('id', questionIds)
    .select('id');
  if (deleteError) {
    console.error('[/api/manage/questions/bulk-delete] delete failed:', deleteError.message);
    return NextResponse.json({ error: 'Could not delete the selected questions. They may be referenced by existing records.' }, { status: 400 });
  }

  return NextResponse.json({ deletedCount: deletedQuestions?.length ?? 0 });
}
