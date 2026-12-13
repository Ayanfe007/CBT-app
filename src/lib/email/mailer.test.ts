import { describe, expect, it } from 'vitest';
import { createOtpEmailContent } from './mailer';

describe('createOtpEmailContent', () => {
  it('builds signup email content with an expiry and code', () => {
    const content = createOtpEmailContent({
      code: '482913',
      purpose: 'signup',
      expiresInMinutes: 8,
    });

    expect(content.subject).toContain('Verify');
    expect(content.text).toContain('482913');
    expect(content.text).toContain('8 minutes');
    expect(content.html).toContain('482913');
  });

  it('uses purpose-specific subjects', () => {
    expect(
      createOtpEmailContent({ code: '123456', purpose: 'password_reset' }).subject
    ).toContain('Reset');
    expect(
      createOtpEmailContent({ code: '123456', purpose: 'legacy_completion' }).subject
    ).toContain('Complete');
  });

  it('escapes code content in HTML', () => {
    const content = createOtpEmailContent({
      code: '<img src=x onerror=alert(1)>',
      purpose: 'signup',
    });

    expect(content.html).not.toContain('<img');
    expect(content.html).toContain('&lt;img');
  });
});
