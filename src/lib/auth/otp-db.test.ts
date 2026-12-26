import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => {
  const mockAdmin = { rpc: vi.fn() };
  return { getSupabaseAdmin: () => mockAdmin };
});
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { hashOtp } from './otp';
import { consumeOtpChallenge, issueOtpChallenge } from './otp-db';

const mockRpc = getSupabaseAdmin().rpc as unknown as ReturnType<typeof vi.fn>;
const secret = 'test-only-otp-hmac-secret-at-least-32-chars';

describe('OTP database helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OTP_HMAC_SECRET = secret;
  });

  it('stores only the keyed OTP digest when issuing a challenge', async () => {
    mockRpc.mockResolvedValue({ data: 'challenge-id', error: null });

    const issued = await issueOtpChallenge({
      email: ' Student@Example.com ',
      purpose: 'signup',
    });

    expect(issued.challengeId).toBe('challenge-id');
    expect(issued.code).toMatch(/^\d{6}$/);
    expect(mockRpc).toHaveBeenCalledWith('issue_auth_otp', {
      p_email: 'student@example.com',
      p_purpose: 'signup',
      p_code_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_profile_id: null,
      p_ttl_seconds: 600,
    });
    expect(mockRpc.mock.calls[0][1].p_code_hash).not.toBe(issued.code);
  });

  it('atomically consumes an OTP using its keyed digest', async () => {
    mockRpc.mockResolvedValue({
      data: [{
        is_valid: true,
        profile_id: 'profile-id',
        challenge_id: 'challenge-id',
        attempts_left: 5,
      }],
      error: null,
    });

    const result = await consumeOtpChallenge({
      email: 'Student@Example.com',
      purpose: 'password_reset',
      code: '004219',
    });

    expect(mockRpc).toHaveBeenCalledWith('consume_auth_otp', {
      p_email: 'student@example.com',
      p_purpose: 'password_reset',
      p_code_hash: hashOtp({
        email: 'student@example.com',
        purpose: 'password_reset',
        code: '004219',
        secret,
      }),
    });
    expect(result).toEqual({
      valid: true,
      profileId: 'profile-id',
      challengeId: 'challenge-id',
      attemptsLeft: 5,
    });
  });
});
