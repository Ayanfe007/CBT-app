import { describe, expect, it } from 'vitest';
import {
  getQuestionDocumentKind,
  hasDocxZipSignature,
  hasPdfSignature,
  MAX_QUESTION_DOCUMENT_BYTES,
  normalizeExtractedQuestionText,
} from './question-document.shared';

describe('question document upload helpers', () => {
  it('accepts PDF and Word extensions without case sensitivity', () => {
    expect(getQuestionDocumentKind('Questions.PDF')).toBe('pdf');
    expect(getQuestionDocumentKind('exam.docx')).toBe('docx');
  });

  it('rejects missing extensions and unsupported document types', () => {
    expect(getQuestionDocumentKind('questions.doc')).toBeNull();
    expect(getQuestionDocumentKind('questions.txt')).toBeNull();
    expect(getQuestionDocumentKind('questions')).toBeNull();
  });

  it('allows documents up to four and a half mebibytes', () => {
    expect(MAX_QUESTION_DOCUMENT_BYTES).toBe(4.5 * 1024 * 1024);
  });

  it('recognizes a PDF header within the first 1024 bytes', () => {
    const bytes = new TextEncoder().encode(`${' '.repeat(12)}%PDF-1.7`);
    expect(hasPdfSignature(bytes)).toBe(true);
    expect(hasPdfSignature(new TextEncoder().encode('not a PDF'))).toBe(false);

    const lateHeader = new Uint8Array(1031);
    lateHeader.set(new TextEncoder().encode('%PDF-1.7'), 1023);
    expect(hasPdfSignature(lateHeader)).toBe(false);
  });

  it('recognizes a DOCX ZIP container', () => {
    expect(hasDocxZipSignature(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]))).toBe(true);
    expect(hasDocxZipSignature(new TextEncoder().encode('not a Word document'))).toBe(false);
  });

  it('removes standalone PDF page counters without altering surrounding text', () => {
    expect(normalizeExtractedQuestionText('Option A\n-- 54 of 104 --\nOption B'))
      .toBe('Option A\nOption B');
  });

  it('normalizes line endings and empty extraction output', () => {
    expect(normalizeExtractedQuestionText('  Question\r\nText\f  ')).toBe('Question\nText');
    expect(normalizeExtractedQuestionText('\u0000\u00a0\f')).toBe('');
  });
});
