import { createHmac, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { normalizeEmail } from './otp';

const SIGNUP_VERIFICATION_COOKIE = 'cbt_signup_verification';
const SIGNUP_VERIFICATION_COOKIE_PATH = '/api/auth/signup';
const SIGNUP_VERIFICATION_TTL_SECONDS = 10 * 60;
const SIGNUP_VERIFICATION_ISSUER = 'cbt-app';
const SIGNUP_VERIFICATION_AUDIENCE = 'signup-completion';

type SignupIdentity = {
  email: string;
  username: string;
  fullName: string;
};

function getOtpSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('OTP_HMAC_SECRET must be configured with at least 32 characters.');
  }
  return secret;
}

function getSigningKey(): Uint8Array {
  return createHmac('sha256', getOtpSecret())
    .update('cbt-signup-verification-signing-key-v1')
    .digest();
}

function getIdentityDigest(input: SignupIdentity): Buffer {
  const message = [
    'cbt-signup-verified-identity-v1',
    normalizeEmail(input.email),
    input.username.trim().toLowerCase(),
    input.fullName.trim(),
  ].join('\u0000');

  return createHmac('sha256', getOtpSecret()).update(message).digest();
}

export async function createSignupVerificationToken(input: SignupIdentity): Promise<string> {
  return new SignJWT({
    purpose: 'signup-email-verified',
    identity_digest: getIdentityDigest(input).toString('hex'),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(SIGNUP_VERIFICATION_ISSUER)
    .setAudience(SIGNUP_VERIFICATION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SIGNUP_VERIFICATION_TTL_SECONDS}s`)
    .sign(getSigningKey());
}

export async function isSignupVerificationTokenValid(
  token: string,
  input: SignupIdentity,
): Promise<boolean> {
  const key = getSigningKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      issuer: SIGNUP_VERIFICATION_ISSUER,
      audience: SIGNUP_VERIFICATION_AUDIENCE,
    });
    if (
      payload.purpose !== 'signup-email-verified' ||
      typeof payload.identity_digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(payload.identity_digest)
    ) {
      return false;
    }

    const receivedDigest = Buffer.from(payload.identity_digest, 'hex');
    const expectedDigest = getIdentityDigest(input);
    return receivedDigest.length === expectedDigest.length
      && timingSafeEqual(receivedDigest, expectedDigest);
  } catch {
    return false;
  }
}

export async function issueSignupVerificationCookie(input: SignupIdentity): Promise<void> {
  const token = await createSignupVerificationToken(input);
  const cookieStore = await cookies();
  cookieStore.set(SIGNUP_VERIFICATION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: SIGNUP_VERIFICATION_COOKIE_PATH,
    maxAge: SIGNUP_VERIFICATION_TTL_SECONDS,
  });
}

export async function hasSignupVerificationCookie(input: SignupIdentity): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SIGNUP_VERIFICATION_COOKIE)?.value;
  if (!token) return false;
  return isSignupVerificationTokenValid(token, input);
}

export async function clearSignupVerificationCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SIGNUP_VERIFICATION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: SIGNUP_VERIFICATION_COOKIE_PATH,
    maxAge: 0,
  });
}
