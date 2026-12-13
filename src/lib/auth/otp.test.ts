import { describe, expect, it } from 'vitest';
import { generateOtpCode, hashOtp } from './otp';

const secret = 'test-only-otp-hmac-secret-at-least-32-chars';

describe('OTP helpers', () => {
  it('generates six digits, including leading zeroes when needed', () => {
    expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });

  it('normalizes email before hashing', () => {
    const first = hashOtp({
      email: ' Student@Example.com ',
      purpose: 'signup',
      code: '004219',
      secret,
    });
    const second = hashOtp({
      email: 'student@example.com',
      purpose: 'signup',
      code: '004219',
      secret,
    });

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it('binds a code digest to its purpose and rejects malformed codes', () => {
    const signupHash = hashOtp({
      email: 'student@example.com',
      purpose: 'signup',
      code: '004219',
      secret,
    });
    const resetHash = hashOtp({
      email: 'student@example.com',
      purpose: 'password_reset',
      code: '004219',
      secret,
    });

    expect(signupHash).not.toBe(resetHash);
    expect(() => hashOtp({
      email: 'student@example.com',
      purpose: 'signup',
      code: '12345',
      secret,
    })).toThrow('OTP must be exactly six digits.');
  });
});
