import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => {
  const mockAdmin = { from: vi.fn() };
  return { getSupabaseAdmin: () => mockAdmin };
});
vi.mock('./sessions', () => ({
  getSession: vi.fn(),
}));

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { finalizeExpiredSessions } from './grading';

const mockFrom = getSupabaseAdmin().from as unknown as ReturnType<typeof vi.fn>;

type QueryResult = {
  data: unknown[] | null;
  error: { message: string } | null;
};

function makeBuilder(result: QueryResult) {
  const builder: any = {
    select: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    then: (resolve: (value: QueryResult) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

describe('finalizeExpiredSessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('orders in-progress sessions by the real started_at column', async () => {
    const query = makeBuilder({ data: [], error: null });
    mockFrom.mockReturnValue(query);

    const result = await finalizeExpiredSessions();

    expect(mockFrom).toHaveBeenCalledWith('test_sessions');
    expect(query.order).toHaveBeenCalledWith('started_at', { ascending: true });
    expect(result).toEqual({ expired: 0, abandoned: 0, graded: 0, results: [] });
  });

  it('surfaces a failed session query instead of silently reporting no work', async () => {
    const query = makeBuilder({ data: null, error: { message: 'database unavailable' } });
    mockFrom.mockReturnValue(query);

    await expect(finalizeExpiredSessions()).rejects.toThrow(
      'Could not fetch in-progress sessions for finalization: database unavailable',
    );
  });
});
