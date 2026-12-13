import { createHmac, randomInt } from 'node:crypto';
import type { OtpPurpose } from '@/lib/email/mailer';

const OTP_PATTERN = /^\d{6}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/**
 * HMAC protects low-entropy six-digit OTPs if the database is read. Store only
 * this digest in auth_otp_challenges; never store/log the raw OTP.
 */
export function hashOtp(input: {
  email: string;
  purpose: OtpPurpose;
  code: string;
  secret?: string;
}): string {
  if (!OTP_PATTERN.test(input.code)) {
    throw new Error('OTP must be exactly six digits.');
  }
  const secret = input.secret ?? process.env.OTP_HMAC_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('OTP_HMAC_SECRET must be configured with at least 32 characters.');
  }

  const message = [
    'cbt-otp-v1',
    input.purpose,
    normalizeEmail(input.email),
    input.code,
  ].join('\u0000');

  return createHmac('sha256', secret).update(message).digest('hex');
}
