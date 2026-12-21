import { describe, expect, it } from 'vitest';
import { extractQuestionDocumentText, getQuestionDocumentKind } from './question-document';

describe('question document import', () => {
  it('recognizes modern Word and PDF file extensions without case sensitivity', () => {
    expect(getQuestionDocumentKind('Questions.DOCX')).toBe('docx');
    expect(getQuestionDocumentKind('exam.pdf')).toBe('pdf');
  });

  it('rejects unsupported or legacy document extensions', () => {
    expect(getQuestionDocumentKind('questions.doc')).toBeNull();
    expect(getQuestionDocumentKind('questions.txt')).toBeNull();
    expect(getQuestionDocumentKind('questions')).toBeNull();
  });

  it('rejects files with a supported extension but invalid file signatures', async () => {
    await expect(extractQuestionDocumentText('questions.docx', Buffer.from('not a docx')))
      .rejects.toThrow('does not appear to be a valid .docx');
    await expect(extractQuestionDocumentText('questions.pdf', Buffer.from('not a PDF')))
      .rejects.toThrow('does not appear to be a valid PDF');
  });
});
