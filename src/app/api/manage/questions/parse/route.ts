import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { parseQuestions, type ParseResult, isParsedQuestion } from '@/lib/parser';
import {
  extractQuestionDocumentText,
  getQuestionDocumentKind,
  MAX_QUESTION_DOCUMENT_BYTES,
} from '@/lib/question-document';

const textSchema = z.object({ text: z.string().min(1).max(1_000_000) });

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!(await verifyAdminSession())) {
    return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
  }

  let text: string;
  let sourceFileName: string | null = null;
  if (req.headers.get('content-type')?.toLowerCase().includes('multipart/form-data')) {
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch (error) {
      console.error('[questions-parse] could not read multipart form data:', error instanceof Error ? error.message : error);
      return NextResponse.json({ error: 'Could not read the uploaded form data.' }, { status: 400 });
    }

    const file = formData.get('file');
    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'Choose a Word (.docx) or PDF document.' }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: 'The selected document is empty.' }, { status: 400 });
    }
    if (file.size > MAX_QUESTION_DOCUMENT_BYTES) {
      return NextResponse.json({ error: 'The document is too large. Maximum upload size is 4 MB.' }, { status: 413 });
    }
    if (!getQuestionDocumentKind(file.name)) {
      return NextResponse.json({ error: 'Unsupported file type. Upload a Word document (.docx) or PDF.' }, { status: 415 });
    }

    try {
      text = await extractQuestionDocumentText(file.name, new Uint8Array(await file.arrayBuffer()));
      sourceFileName = file.name;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not extract text from this document.';
      console.error('[questions-parse] document extraction failed:', {
        fileName: file.name,
        fileSize: file.size,
        error: message,
      });
      return NextResponse.json({ error: message }, { status: 422 });
    }
  } else {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    const parsedBody = textSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json({ error: 'Enter or upload question text to preview.' }, { status: 400 });
    }
    text = parsedBody.data.text;
  }

  let results: ParseResult[];
  try {
    results = parseQuestions(text);
  } catch (error) {
    console.error('[questions-parse] question parser failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'The extracted text could not be parsed. Try pasting the text directly or splitting the document.' }, { status: 500 });
  }
  const valid = results.filter(isParsedQuestion) as ParseResult[];
  const errors = results.filter((result) => !isParsedQuestion(result)) as ParseResult[];

  return NextResponse.json({
    valid,
    errors,
    total: results.length,
    validCount: valid.length,
    errorCount: errors.length,
    sourceText: text,
    sourceFileName,
  });
}
