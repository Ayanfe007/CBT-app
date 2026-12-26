import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyStudentSession } from '@/lib/auth/verify';
import { saveAnswers } from '@/lib/db/sessions';

const storedAnswerSchema = z.object({
  letter: z.enum(['A', 'B', 'C', 'D']).optional(),
  text: z.string().max(5_000).optional(),
  seq: z.number().int().nonnegative(),
}).refine(
  (answer) => (answer.letter ? 1 : 0) + (answer.text !== undefined ? 1 : 0) === 1,
  { message: 'Provide either an MCQ letter or German text.' },
);

const answerEntry = z.object({
  sessionId: z.string().uuid(),
  answers: z.record(z.string(), storedAnswerSchema),
  clientSeq: z.number().int().nonnegative().default(0),
});

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const student = await verifyStudentSession();
    if (!student) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const parsed = answerEntry.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    try {
      const result = await saveAnswers({
        sessionId: parsed.data.sessionId,
        studentId: student.studentId,
        answers: parsed.data.answers,
        clientSeq: parsed.data.clientSeq,
      });
      return NextResponse.json({ ok: true, ...result });
    } catch (err: any) {
      console.error('[/api/test/answers] error:', err);
      const status = err?.message === 'Not your session.' ? 403 : 400;
      return NextResponse.json({ error: err.message || 'Save failed.' }, { status });
    }
  } catch (err: any) {
    console.error('[/api/test/answers] fatal:', err);
    return NextResponse.json({ error: err.message || 'Save failed.' }, { status: 500 });
  }
}
