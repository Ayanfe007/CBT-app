import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { matchesConfiguredAdminSlug } from './slug';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('admin portal slug', () => {
  it('uses the readable default when ADMIN_PORTAL_SLUG is unset or blank', () => {
    vi.stubEnv('ADMIN_PORTAL_SLUG', '');
    expect(matchesConfiguredAdminSlug('setquestions')).toBe(true);
  });

  it('matches the configured route prefix exactly', () => {
    vi.stubEnv('ADMIN_PORTAL_SLUG', 'front-desk-2026');

    expect(matchesConfiguredAdminSlug('front-desk-2026')).toBe(true);
    expect(matchesConfiguredAdminSlug('Front-desk-2026')).toBe(false);
    expect(matchesConfiguredAdminSlug('front-desk-2026x')).toBe(false);
  });

  it('rejects short, overlong, or malformed configured slugs and candidates', () => {
    vi.stubEnv('ADMIN_PORTAL_SLUG', 'setquestions');
    expect(matchesConfiguredAdminSlug('short')).toBe(false);
    expect(matchesConfiguredAdminSlug('setquestions/login')).toBe(false);

    vi.stubEnv('ADMIN_PORTAL_SLUG', 'bad/segment');
    expect(matchesConfiguredAdminSlug('bad/segment')).toBe(false);

    vi.stubEnv('ADMIN_PORTAL_SLUG', 'a'.repeat(65));
    expect(matchesConfiguredAdminSlug('a'.repeat(65))).toBe(false);
  });
});
