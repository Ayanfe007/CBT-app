import 'server-only';
import { timingSafeEqual } from 'node:crypto';

const ADMIN_SLUG_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

/** Server-only comparison. Never serialize ADMIN_SLUG into client code or metadata. */
export function matchesConfiguredAdminSlug(candidate: string): boolean {
  const configured = process.env.ADMIN_SLUG;
  if (
    !configured ||
    !ADMIN_SLUG_PATTERN.test(configured) ||
    !ADMIN_SLUG_PATTERN.test(candidate)
  ) {
    return false;
  }

  const expectedBytes = Buffer.from(configured, 'utf8');
  const candidateBytes = Buffer.from(candidate, 'utf8');
  if (expectedBytes.length !== candidateBytes.length) return false;
  return timingSafeEqual(expectedBytes, candidateBytes);
}
