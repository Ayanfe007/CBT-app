import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSignupVerificationToken,
  isSignupVerificationTokenValid,
} from './signup-verification';

const identity = {
  email: 'Student@example.com',
  username: 'Student7',
  fullName: 'Student Example',
};

describe('signup email verification token', () => {
  beforeEach(() => {
    process.env.OTP_HMAC_SECRET = 'test-only-otp-hmac-secret-at-least-32-chars';
  });

  it('validates only for the same signup identity', async () => {
    const token = await createSignupVerificationToken(identity);

    expect(await isSignupVerificationTokenValid(token, identity)).toBe(true);
    expect(await isSignupVerificationTokenValid(token, {
      ...identity,
      email: 'other@example.com',
    })).toBe(false);
    expect(await isSignupVerificationTokenValid(token, {
      ...identity,
      fullName: 'A Different Name',
    })).toBe(false);
  });

  it('does not expose signup identity details in the signed token payload', async () => {
    const token = await createSignupVerificationToken(identity);
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));

    expect(payload.email).toBeUndefined();
    expect(payload.username).toBeUndefined();
    expect(payload.fullName).toBeUndefined();
    expect(payload.purpose).toBe('signup-email-verified');
  });

  it('rejects a malformed or tampered token', async () => {
    const token = await createSignupVerificationToken(identity);

    expect(await isSignupVerificationTokenValid('not-a-token', identity)).toBe(false);
    expect(await isSignupVerificationTokenValid(`${token}x`, identity)).toBe(false);
  });
});
