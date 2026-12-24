import { readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../app/api/manage/questions/parse/route';
import { parseQuestions } from './parser';
import { MAX_QUESTION_DOCUMENT_BYTES } from './question-document.shared';

vi.mock('@/lib/auth/verify', () => ({
  verifyAdminSession: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/parser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/parser')>();
  return { ...actual, parseQuestions: vi.fn(actual.parseQuestions) };
});

const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

afterEach(() => {
  consoleInfo.mockClear();
  consoleError.mockClear();
  vi.mocked(parseQuestions).mockClear();
});

async function postFile(fileName: string, bytes: Uint8Array) {
  const formData = new FormData();
  formData.append('file', new Blob([Buffer.from(bytes)], { type: 'application/octet-stream' }), fileName);
  return POST(new Request('http://localhost/api/manage/questions/parse', {
    method: 'POST',
    body: formData,
  }));
}

function postOversizedFile() {
  const arrayBuffer = vi.fn();
  const file = {
    name: 'large.pdf',
    size: MAX_QUESTION_DOCUMENT_BYTES + 1,
    arrayBuffer,
  };
  const formData = { get: vi.fn(() => file) } as unknown as FormData;
  const request = {
    headers: new Headers({ 'content-type': 'multipart/form-data; boundary=test' }),
    formData: vi.fn(async () => formData),
  } as unknown as Request;
  return { request, arrayBuffer };
}

describe('question document parse route', () => {
  it('extracts text from a text-based PDF and returns its preview', async () => {
    const bytes = new Uint8Array(await readFile(new URL('./__fixtures__/text-question.pdf', import.meta.url)));
    const response = await postFile('text-question.pdf', bytes);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.sourceFileName).toBe('text-question.pdf');
    expect(payload.sourceText).toContain('What is 2 + 2?');
    expect(payload.validCount).toBe(1);
    expect(consoleInfo).toHaveBeenCalledWith('[questions-parse] PDF text extracted successfully', {
      fileSizeBytes: bytes.length,
      textCharacters: payload.sourceText.length,
    });
  });

  it('returns 422 for a scanned PDF with no extractable text', async () => {
    const bytes = new Uint8Array(await readFile(new URL('./__fixtures__/scanned-image-only.pdf', import.meta.url)));
    const response = await postFile('scanned-image-only.pdf', bytes);
    const payload = await response.json();

    expect(response.status).toBe(422);
    expect(payload.error).toContain('scanned image and needs OCR');
    expect(payload.sourceText).toBeUndefined();
  });

  it('preserves Word document imports', async () => {
    const bytes = new Uint8Array(await readFile(new URL('./__fixtures__/word-question.docx', import.meta.url)));
    const response = await postFile('word-question.docx', bytes);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.sourceFileName).toBe('word-question.docx');
    expect(payload.sourceText).toContain('What is 2 + 2?');
  });

  it('returns 400 for missing, unsupported, and invalid files', async () => {
    const missingFile = await POST(new Request('http://localhost/api/manage/questions/parse', {
      method: 'POST',
      body: new FormData(),
    }));
    expect(missingFile.status).toBe(400);
    expect((await missingFile.json()).error).toContain('Choose a Word');

    const unsupported = await postFile('questions.txt', new TextEncoder().encode('question text'));
    expect(unsupported.status).toBe(400);
    expect((await unsupported.json()).error).toContain('Word document (.docx) or a PDF');

    const invalidDocx = await postFile('questions.docx', new TextEncoder().encode('not a Word document'));
    expect(invalidDocx.status).toBe(400);
    expect((await invalidDocx.json()).error).toContain('not a valid Word document');

    const invalidPdf = await postFile('broken.pdf', new TextEncoder().encode('%PDF- this is not a valid PDF body'));
    expect(invalidPdf.status).toBe(400);
    expect((await invalidPdf.json()).error).toContain('invalid or corrupted');
  });

  it('returns 413 before reading an oversized file into an array buffer', async () => {
    const { request, arrayBuffer } = postOversizedFile();
    const response = await POST(request);

    expect(response.status).toBe(413);
    expect((await response.json()).error).toContain('4.5 MB or smaller');
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it('logs unexpected thrown errors server-side and returns a safe message', async () => {
    vi.mocked(parseQuestions).mockImplementationOnce(() => {
      throw new Error('synthetic parser failure');
    });
    const response = await POST(new Request('http://localhost/api/manage/questions/parse', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '1. What is 2 + 2?' }),
    }));
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(payload.error).toBe('The request could not be processed. Please try again.');
    expect(JSON.stringify(payload)).not.toContain('synthetic parser failure');
    expect(consoleError).toHaveBeenCalledWith('[questions-parse] request failed:', {
      errorName: 'Error',
      errorMessage: 'synthetic parser failure',
    });
  });

  it('continues to accept pasted question text', async () => {
    const response = await POST(new Request('http://localhost/api/manage/questions/parse', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '1. What is 2 + 2? a. 3 b. 4 c. 5 d. 6 [Ans: B]' }),
    }));

    expect(response.status).toBe(200);
    expect((await response.json()).sourceFileName).toBeNull();
  });
});
