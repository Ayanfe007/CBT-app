import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  getQuestionDocumentKind,
  hasDocxZipSignature,
  hasPdfSignature,
  MAX_EXTRACTED_QUESTION_TEXT_CHARACTERS,
  normalizeExtractedQuestionText,
  SCANNED_PDF_MESSAGE,
  type QuestionDocumentKind,
} from './question-document.shared';

export type QuestionDocumentErrorStatus = 400 | 413 | 422;

export class QuestionDocumentError extends Error {
  constructor(message: string, readonly status: QuestionDocumentErrorStatus) {
    super(message);
    this.name = 'QuestionDocumentError';
  }
}

function isPdfInputError(error: unknown): boolean {
  return error instanceof Error && [
    'InvalidPDFException',
    'FormatError',
    'MissingPDFException',
    'PasswordException',
  ].includes(error.name);
}

/** Extracts selectable text only; image-only/scanned PDFs need OCR. */
export async function extractQuestionDocumentText(
  fileName: string,
  bytes: Uint8Array,
): Promise<string> {
  const kind = getQuestionDocumentKind(fileName);
  if (!kind) {
    throw new QuestionDocumentError('Upload a Word document (.docx) or a PDF file.', 400);
  }
  if (bytes.length === 0) {
    throw new QuestionDocumentError('The selected document is empty.', 400);
  }

  let text: string;
  if (kind === 'docx') {
    if (!hasDocxZipSignature(bytes)) {
      throw new QuestionDocumentError('The selected file is not a valid Word document.', 400);
    }
    try {
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      text = result.value;
    } catch {
      throw new QuestionDocumentError('The selected Word document is invalid or corrupted.', 400);
    }
  } else {
    if (!hasPdfSignature(bytes)) {
      throw new QuestionDocumentError('The selected file is not a valid PDF.', 400);
    }

    let pdf;
    try {
      pdf = await getDocumentProxy(bytes);
    } catch (error) {
      if (isPdfInputError(error)) {
        throw new QuestionDocumentError('The selected PDF is invalid or corrupted.', 400);
      }
      throw error;
    }

    try {
      try {
        const result = await extractText(pdf);
        // unpdf's mergePages option collapses all whitespace, removing the line
        // boundaries that the question-bank parser relies on.
        text = result.text.join('\n');
      } catch (error) {
        if (isPdfInputError(error)) {
          throw new QuestionDocumentError('The selected PDF is invalid or corrupted.', 400);
        }
        throw error;
      }
    } finally {
      await pdf.destroy();
    }
  }

  const normalized = normalizeExtractedQuestionText(text);
  if (!normalized) {
    if (kind === 'pdf') throw new QuestionDocumentError(SCANNED_PDF_MESSAGE, 422);
    throw new QuestionDocumentError('No selectable text was found in this Word document.', 400);
  }
  if (normalized.length > MAX_EXTRACTED_QUESTION_TEXT_CHARACTERS) {
    throw new QuestionDocumentError(
      'This document contains too much text to preview. Split it into smaller files and try again.',
      413,
    );
  }
  return normalized;
}

export type { QuestionDocumentKind };
