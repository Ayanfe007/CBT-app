import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { generateOtpCode, hashOtp, normalizeEmail } from './otp';
import type { OtpPurpose } from '@/lib/email/mailer';

export async function issueOtpChallenge(input: {
  email: string;
  purpose: OtpPurpose;
  profileId?: string | null;
  ttlSeconds?: number;
}): Promise<{ challengeId: string; code: string }> {
  const email = normalizeEmail(input.email);
  const code = generateOtpCode();
  const codeHash = hashOtp({ email, purpose: input.purpose, code });
  const { data, error } = await getSupabaseAdmin().rpc('issue_auth_otp', {
    p_email: email,
    p_purpose: input.purpose,
    p_code_hash: codeHash,
    p_profile_id: input.profileId ?? null,
    p_ttl_seconds: input.ttlSeconds ?? 600,
  });

  if (error || typeof data !== 'string') {
    throw new Error('Could not create a verification challenge.');
  }

  // The raw code is returned only to the calling Node.js route for email delivery.
  return { challengeId: data, code };
}

export async function consumeOtpChallenge(input: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<{
  valid: boolean;
  profileId: string | null;
  challengeId: string | null;
  attemptsLeft: number;
}> {
  const email = normalizeEmail(input.email);
  const codeHash = hashOtp({ email, purpose: input.purpose, code: input.code });
  const { data, error } = await getSupabaseAdmin().rpc('consume_auth_otp', {
    p_email: email,
    p_purpose: input.purpose,
    p_code_hash: codeHash,
  });

  if (error) throw new Error('Could not verify the code. Please try again.');
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.is_valid !== 'boolean') {
    throw new Error('Code verification service returned an invalid response.');
  }

  return {
    valid: row.is_valid,
    profileId: row.profile_id ? String(row.profile_id) : null,
    challengeId: row.challenge_id ? String(row.challenge_id) : null,
    attemptsLeft: Number(row.attempts_left ?? 0),
  };
}
