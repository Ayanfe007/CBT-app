import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

export const MAX_QUESTION_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const MAX_EXTRACTED_QUESTION_TEXT_CHARACTERS = 500_000;

export type QuestionDocumentKind = 'docx' | 'pdf';

export function getQuestionDocumentKind(fileName: string): QuestionDocumentKind | null {
  const extension = fileName.trim().toLowerCase().split('.').pop();
  if (extension === 'docx' || extension === 'pdf') return extension;
  return null;
}

export function normalizeExtractedQuestionText(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/\f/g, '\n')
    // Remove page counters emitted by some PDF text layers so they do not
    // become part of an answer option during question parsing.
    .replace(/^[ \t]*--[ \t]*\d+[ \t]+of[ \t]+\d+[ \t]*--[ \t]*\n?/gim, '')
    .trim();
}

/** Extracts selectable text only; image-only/scanned documents need OCR. */
export async function extractQuestionDocumentText(
  fileName: string,
  bytes: Uint8Array,
): Promise<string> {
  const kind = getQuestionDocumentKind(fileName);
  if (!kind) throw new Error('Choose a Word document (.docx) or a PDF file.');

  let text: string;
  if (kind === 'docx') {
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new Error('This does not appear to be a valid .docx document.');
    }
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    text = result.value;
  } else {
    if (bytes.length < 5 || Buffer.from(bytes.subarray(0, 5)).toString('ascii') !== '%PDF-') {
      throw new Error('This does not appear to be a valid PDF file.');
    }
    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      const result = await parser.getText();
      text = result.text;
    } finally {
      await parser.destroy();
    }
  }

  const normalized = normalizeExtractedQuestionText(text);
  if (!normalized) {
    throw new Error('No selectable text was found. Scanned/image-only documents are not supported; use a text-based PDF or Word document.');
  }
  if (normalized.length > MAX_EXTRACTED_QUESTION_TEXT_CHARACTERS) {
    throw new Error('The extracted text is too large. Split the document into smaller files and upload them separately.');
  }
  return normalized;
}
