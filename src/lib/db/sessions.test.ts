import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => {
  const mockAdmin = { from: vi.fn(), rpc: vi.fn() };
  return { getSupabaseAdmin: () => mockAdmin };
});
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createSession, extendTime, markSubmitted } from './sessions';

const mockFrom = getSupabaseAdmin().from as unknown as ReturnType<typeof vi.fn>;
const mockRpc = getSupabaseAdmin().rpc as unknown as ReturnType<typeof vi.fn>;

describe('createSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a configured attempt through the atomic timer-start RPC', async () => {
    const row = {
      id: 'session-1',
      started_at: '2026-10-31T12:00:00.000Z',
      ends_at: '2026-10-31T12:30:00.000Z',
    };
    mockRpc.mockResolvedValue({ data: row, error: null });

    const result = await createSession({
      studentId: 'student-1',
      courseId: 'course-1',
      assessmentId: 'assessment-1',
      runMode: 'exam',
      assessmentTitle: 'Midterm',
      assessmentType: 'exam',
      selectedLevel: 100,
      selectedDurationMinutes: 30,
      selectedQuestionCount: 20,
      questionOrder: ['q1', 'q2'],
    });

    expect(mockRpc).toHaveBeenCalledWith('create_assessment_test_session', {
      p_student_id: 'student-1',
      p_course_id: 'course-1',
      p_assessment_id: 'assessment-1',
      p_run_mode: 'exam',
      p_assessment_title_snapshot: 'Midterm',
      p_assessment_type_snapshot: 'exam',
      p_selected_level: 100,
      p_selected_duration_minutes: 30,
      p_selected_question_count: 20,
      p_question_order: ['q1', 'q2'],
    });
    expect(result).toEqual(row);
  });
});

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
