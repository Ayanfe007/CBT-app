import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => {
  const mockAdmin = { rpc: vi.fn() };
  return { getSupabaseAdmin: () => mockAdmin };
});
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { consumeDatabaseRateLimit } from './rate-limit-db';

const mockRpc = getSupabaseAdmin().rpc as unknown as ReturnType<typeof vi.fn>;
const secret = 'test-rate-limit-hmac-secret-at-least-32-characters';

describe('consumeDatabaseRateLimit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RATE_LIMIT_HMAC_SECRET = secret;
  });

  it('sends only a digest to the atomic PostgreSQL limiter', async () => {
    mockRpc.mockResolvedValue({
      data: [{ allowed: true, remaining: 4, reset_at: '2026-10-31T12:01:00.000Z' }],
      error: null,
    });

    const result = await consumeDatabaseRateLimit({
      identity: 'signup:203.0.113.1:student@example.com',
      maxRequests: 5,
      windowSeconds: 60,
    });

    expect(mockRpc).toHaveBeenCalledWith('consume_rate_limit', {
      p_key_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_max_requests: 5,
      p_window_seconds: 60,
    });
    const sentHash = mockRpc.mock.calls[0][1].p_key_hash;
    expect(sentHash).not.toContain('203.0.113.1');
    expect(sentHash).not.toContain('student@example.com');
    expect(result).toEqual({
      allowed: true,
      remaining: 4,
      resetAt: Date.parse('2026-10-31T12:01:00.000Z'),
    });
  });

  it('fails closed when the shared limiter cannot be reached', async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error('offline') });

    await expect(consumeDatabaseRateLimit({
      identity: 'login:203.0.113.1',
      maxRequests: 5,
      windowSeconds: 60,
    })).rejects.toThrow('Rate-limit service is unavailable.');
  });
});
