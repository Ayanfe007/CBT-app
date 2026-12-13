import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { matchesConfiguredAdminSlug } from './slug';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('secret admin slug', () => {
  it('fails closed when ADMIN_SLUG is unset', () => {
    vi.stubEnv('ADMIN_SLUG', '');
    expect(matchesConfiguredAdminSlug('a'.repeat(64))).toBe(false);
  });

  it('matches only a sufficiently long URL-safe configured value', () => {
    const secretSlug = 'a'.repeat(64);
    vi.stubEnv('ADMIN_SLUG', secretSlug);

    expect(matchesConfiguredAdminSlug(secretSlug)).toBe(true);
    expect(matchesConfiguredAdminSlug(`${secretSlug}b`)).toBe(false);
    expect(matchesConfiguredAdminSlug('short')).toBe(false);
    expect(matchesConfiguredAdminSlug('x'.repeat(32) + '/nested')).toBe(false);
  });

  it('fails closed for a weak or malformed configured value', () => {
    vi.stubEnv('ADMIN_SLUG', 'weak-secret');
    expect(matchesConfiguredAdminSlug('weak-secret')).toBe(false);

    vi.stubEnv('ADMIN_SLUG', 'bad/segment'.padEnd(40, 'x'));
    expect(matchesConfiguredAdminSlug('bad/segment'.padEnd(40, 'x'))).toBe(false);
  });
});
