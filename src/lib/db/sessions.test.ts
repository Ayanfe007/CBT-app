import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: { from: vi.fn(), rpc: vi.fn() },
}));
import { supabaseAdmin } from '@/lib/supabase/admin';
import { extendTime, markSubmitted } from './sessions';

const mockFrom = supabaseAdmin.from as unknown as ReturnType<typeof vi.fn>;
const mockRpc = supabaseAdmin.rpc as unknown as ReturnType<typeof vi.fn>;

describe('markSubmitted', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks the session submitted without replacing the already-saved answer map', async () => {
    const builder: any = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ error: null }),
    };
    mockFrom.mockReturnValue(builder);

    await markSubmitted({
      sessionId: 'session-1',
      submitType: 'manual',
      submittedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(mockFrom).toHaveBeenCalledWith('test_sessions');
    expect(builder.update).toHaveBeenCalledOnce();
    expect(builder.update).toHaveBeenCalledWith({
      submitted_at: '2026-01-01T00:00:00.000Z',
      submit_type: 'manual',
    });
  });
});

describe('extendTime', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses the atomic database extension function and returns its end time', async () => {
    mockRpc.mockResolvedValue({
      data: '2026-10-31T12:05:00.000Z',
      error: null,
    });

    const result = await extendTime('session-1', 5);

    expect(mockRpc).toHaveBeenCalledWith('extend_test_session_time', {
      p_session_id: 'session-1',
      p_minutes: 5,
    });
    expect(result).toEqual({ endsAt: '2026-10-31T12:05:00.000Z' });
  });

  it('rejects invalid extension lengths before calling the database', async () => {
    await expect(extendTime('session-1', 0)).rejects.toThrow(
      'Extension must be between 1 and 60 minutes.'
    );
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
