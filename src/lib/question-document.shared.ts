export const MAX_QUESTION_DOCUMENT_BYTES = 4.5 * 1024 * 1024;
export const MAX_EXTRACTED_QUESTION_TEXT_CHARACTERS = 500_000;
export const SCANNED_PDF_MESSAGE = 'This PDF has no extractable text. It appears to be a scanned image and needs OCR before it can be used.';

export type QuestionDocumentKind = 'docx' | 'pdf';

export function getQuestionDocumentKind(fileName: string): QuestionDocumentKind | null {
  const normalizedName = fileName.trim().toLowerCase();
  if (normalizedName.endsWith('.docx')) return 'docx';
  if (normalizedName.endsWith('.pdf')) return 'pdf';
  return null;
}

export function hasPdfSignature(bytes: Uint8Array): boolean {
  const header = bytes.subarray(0, Math.min(bytes.length, 1024));
  for (let index = 0; index <= header.length - 5; index += 1) {
    if (
      header[index] === 0x25 &&
      header[index + 1] === 0x50 &&
      header[index + 2] === 0x44 &&
      header[index + 3] === 0x46 &&
      header[index + 4] === 0x2d
    ) return true;
  }
  return false;
}

export function hasDocxZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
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
