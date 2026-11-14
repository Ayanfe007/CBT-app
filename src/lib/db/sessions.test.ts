import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: { from: vi.fn() },
}));
import { supabaseAdmin } from '@/lib/supabase/admin';
import { markSubmitted } from './sessions';

const mockFrom = supabaseAdmin.from as unknown as ReturnType<typeof vi.fn>;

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
