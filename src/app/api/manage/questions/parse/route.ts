import { z } from 'zod';
import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/auth/verify';
import { parseQuestions, type ParseResult, isParsedQuestion } from '@/lib/parser';
import {
  extractQuestionDocumentText,
  QuestionDocumentError,
} from '@/lib/question-document';
import { getQuestionDocumentKind, MAX_QUESTION_DOCUMENT_BYTES } from '@/lib/question-document.shared';

const textSchema = z.object({ text: z.string().min(1).max(1_000_000) });
const MAX_UPLOAD_MESSAGE = 'Documents must be 4.5 MB or smaller.';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    if (!(await verifyAdminSession())) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    let text: string;
    let sourceFileName: string | null = null;
    if (req.headers.get('content-type')?.toLowerCase().includes('multipart/form-data')) {
      let formData: FormData;
      try {
        formData = await req.formData();
      } catch {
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
        return NextResponse.json({ error: MAX_UPLOAD_MESSAGE }, { status: 413 });
      }
      if (!getQuestionDocumentKind(file.name)) {
        return NextResponse.json({ error: 'Upload a Word document (.docx) or a PDF file.' }, { status: 400 });
      }

      // Check the declared size before making another full in-memory copy.
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        text = await extractQuestionDocumentText(file.name, bytes);
      } catch (error) {
        if (error instanceof QuestionDocumentError) {
          return NextResponse.json({ error: error.message }, { status: error.status });
        }
        throw error;
      }

      sourceFileName = file.name;
      if (getQuestionDocumentKind(file.name) === 'pdf') {
        console.info('[questions-parse] PDF text extracted successfully', {
          fileSizeBytes: file.size,
          textCharacters: text.length,
        });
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
        return NextResponse.json({ error: 'Enter question text or upload a document.' }, { status: 400 });
      }
      text = parsedBody.data.text;
    }

    const results: ParseResult[] = parseQuestions(text);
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
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('[questions-parse] request failed:', { errorName, errorMessage });
    return NextResponse.json({
      error: 'The request could not be processed. Please try again.',
    }, { status: 500 });
  }
}
