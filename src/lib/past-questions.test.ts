import { describe, expect, it } from 'vitest';
import { getGoogleDriveFolderUrl } from './past-questions';

describe('Google Drive past-questions folder link', () => {
  it('accepts an HTTPS Drive folder link', () => {
    expect(getGoogleDriveFolderUrl('https://drive.google.com/drive/folders/example-id?usp=sharing'))
      .toBe('https://drive.google.com/drive/folders/example-id?usp=sharing');
  });

  it('accepts a signed-in Google Drive folder path', () => {
    expect(getGoogleDriveFolderUrl('https://drive.google.com/drive/u/0/folders/example-id'))
      .toBe('https://drive.google.com/drive/u/0/folders/example-id');
  });

  it('rejects missing, non-HTTPS, non-Google, and non-folder links', () => {
    expect(getGoogleDriveFolderUrl(null)).toBeNull();
    expect(getGoogleDriveFolderUrl('http://drive.google.com/drive/folders/example-id')).toBeNull();
    expect(getGoogleDriveFolderUrl('https://example.com/drive/folders/example-id')).toBeNull();
    expect(getGoogleDriveFolderUrl('https://drive.google.com/file/d/example-id/view')).toBeNull();
    expect(getGoogleDriveFolderUrl('not a URL')).toBeNull();
  });
});
