import 'server-only';
import { timingSafeEqual } from 'node:crypto';

const DEFAULT_ADMIN_PORTAL_SLUG = 'setquestions';
const ADMIN_PORTAL_SLUG_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

/**
 * Server-only route-prefix check. This readable slug is not a credential:
 * admin pages and APIs still require a verified admin profile session.
 */
export function matchesConfiguredAdminSlug(candidate: string): boolean {
  const configured = process.env.ADMIN_PORTAL_SLUG?.trim() || DEFAULT_ADMIN_PORTAL_SLUG;
  if (
    !ADMIN_PORTAL_SLUG_PATTERN.test(configured) ||
    !ADMIN_PORTAL_SLUG_PATTERN.test(candidate)
  ) {
    return false;
  }

  const expectedBytes = Buffer.from(configured, 'utf8');
  const candidateBytes = Buffer.from(candidate, 'utf8');
  if (expectedBytes.length !== candidateBytes.length) return false;
  return timingSafeEqual(expectedBytes, candidateBytes);
}
