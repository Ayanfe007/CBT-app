-- 009: Add assessment options, run-mode timing, and per-attempt question counts.
-- Additive and idempotent. Do not rerun or edit migration 007.
-- Existing courses receive one default Test assessment so current students keep access.
-- Questions remain in the existing course-level bank and can be used by each
-- assessment option for that course; no question/session/result rows are deleted.

BEGIN;

CREATE TABLE IF NOT EXISTS public.assessment_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  assessment_type text NOT NULL DEFAULT 'test'
    CHECK (assessment_type IN ('test', 'exam')),
  is_active boolean NOT NULL DEFAULT true,
  available_from timestamptz,
  available_until timestamptz,
  allow_exam_mode boolean NOT NULL DEFAULT true,
  allow_test_mode boolean NOT NULL DEFAULT true,
  allow_custom_time boolean NOT NULL DEFAULT true,
  exam_mode_duration_minutes integer NOT NULL,
  test_mode_duration_minutes integer NOT NULL,
  max_duration_minutes integer NOT NULL,
  min_custom_duration_minutes integer NOT NULL DEFAULT 1,
  minimum_questions integer NOT NULL DEFAULT 0,
  maximum_questions integer,
  is_legacy_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assessment_options_duration_positive_check CHECK (
    exam_mode_duration_minutes > 0
    AND test_mode_duration_minutes > 0
    AND max_duration_minutes > 0
  ),
  CONSTRAINT assessment_options_mode_duration_max_check CHECK (
    exam_mode_duration_minutes <= max_duration_minutes
    AND test_mode_duration_minutes <= max_duration_minutes
  ),
  CONSTRAINT assessment_options_custom_min_check CHECK (min_custom_duration_minutes >= 1),
  CONSTRAINT assessment_options_min_questions_check CHECK (minimum_questions >= 0),
  CONSTRAINT assessment_options_max_questions_check CHECK (
    maximum_questions IS NULL OR maximum_questions > minimum_questions
  ),
  CONSTRAINT assessment_options_availability_check CHECK (
    available_from IS NULL OR available_until IS NULL OR available_until > available_from
  )
);

CREATE INDEX IF NOT EXISTS assessment_options_course_active_idx
  ON public.assessment_options (course_id, is_active, title);
CREATE UNIQUE INDEX IF NOT EXISTS assessment_options_legacy_default_course_uidx
  ON public.assessment_options (course_id)
  WHERE is_legacy_default;

ALTER TABLE public.test_sessions
  ADD COLUMN IF NOT EXISTS assessment_id uuid
    REFERENCES public.assessment_options(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS run_mode text,
  ADD COLUMN IF NOT EXISTS assessment_title_snapshot text,
  ADD COLUMN IF NOT EXISTS assessment_type_snapshot text,
  ADD COLUMN IF NOT EXISTS selected_level integer,
  ADD COLUMN IF NOT EXISTS selected_duration_minutes integer,
  ADD COLUMN IF NOT EXISTS selected_question_count integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'test_sessions_run_mode_check'
      AND conrelid = 'public.test_sessions'::regclass
  ) THEN
    ALTER TABLE public.test_sessions
      ADD CONSTRAINT test_sessions_run_mode_check
      CHECK (run_mode IS NULL OR run_mode IN ('exam', 'test', 'custom'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'test_sessions_selected_level_positive_check'
      AND conrelid = 'public.test_sessions'::regclass
  ) THEN
    ALTER TABLE public.test_sessions
      ADD CONSTRAINT test_sessions_selected_level_positive_check
      CHECK (selected_level IS NULL OR selected_level > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'test_sessions_selected_duration_positive_check'
      AND conrelid = 'public.test_sessions'::regclass
  ) THEN
    ALTER TABLE public.test_sessions
      ADD CONSTRAINT test_sessions_selected_duration_positive_check
      CHECK (selected_duration_minutes IS NULL OR selected_duration_minutes > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'test_sessions_selected_question_count_positive_check'
      AND conrelid = 'public.test_sessions'::regclass
  ) THEN
    ALTER TABLE public.test_sessions
      ADD CONSTRAINT test_sessions_selected_question_count_positive_check
      CHECK (selected_question_count IS NULL OR selected_question_count > 0);
  END IF;
END;
$$;

-- Create a timed attempt atomically: the timer timestamp is generated in the
-- successful database transaction, never while the student is still choosing.
CREATE OR REPLACE FUNCTION public.create_assessment_test_session(
  p_student_id uuid,
  p_course_id uuid,
  p_assessment_id uuid,
  p_run_mode text,
  p_assessment_title_snapshot text,
  p_assessment_type_snapshot text,
  p_selected_level integer,
  p_selected_duration_minutes integer,
  p_selected_question_count integer,
  p_question_order jsonb
)
RETURNS public.test_sessions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_started_at timestamptz := clock_timestamp();
  v_session public.test_sessions;
BEGIN
  INSERT INTO public.test_sessions (
    student_id,
    course_id,
    assessment_id,
    run_mode,
    assessment_title_snapshot,
    assessment_type_snapshot,
    selected_level,
    selected_duration_minutes,
    selected_question_count,
    question_order,
    answers,
    started_at,
    ends_at
  ) VALUES (
    p_student_id,
    p_course_id,
    p_assessment_id,
    p_run_mode,
    p_assessment_title_snapshot,
    p_assessment_type_snapshot,
    p_selected_level,
    p_selected_duration_minutes,
    p_selected_question_count,
    COALESCE(p_question_order, '[]'::jsonb),
    '{}'::jsonb,
    v_started_at,
    v_started_at + make_interval(mins => p_selected_duration_minutes)
  )
  RETURNING * INTO v_session;

  RETURN v_session;
END;
$$;
REVOKE ALL ON FUNCTION public.create_assessment_test_session(
  uuid, uuid, uuid, text, text, text, integer, integer, integer, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_assessment_test_session(
  uuid, uuid, uuid, text, text, text, integer, integer, integer, jsonb
) TO service_role;

-- Backfill one safe, course-level default option for every pre-existing course.
-- The old course duration is used for both presets and the custom-time ceiling;
-- the old question cap is carried forward when it is positive.
INSERT INTO public.assessment_options (
  course_id,
  title,
  assessment_type,
  is_active,
  allow_exam_mode,
  allow_test_mode,
  allow_custom_time,
  exam_mode_duration_minutes,
  test_mode_duration_minutes,
  max_duration_minutes,
  min_custom_duration_minutes,
  minimum_questions,
  maximum_questions,
  is_legacy_default
)
SELECT
  c.id,
  'General Test',
  'test',
  COALESCE(c.is_active, true),
  true,
  true,
  GREATEST(COALESCE(c.duration_minutes, 30), 1) > 5,
  GREATEST(COALESCE(c.duration_minutes, 30), 1),
  GREATEST(COALESCE(c.duration_minutes, 30), 1),
  GREATEST(COALESCE(c.duration_minutes, 30), 1),
  1,
  0,
  CASE WHEN c.questions_per_test > 0 THEN c.questions_per_test ELSE NULL END,
  true
FROM public.courses AS c
WHERE NOT EXISTS (
  SELECT 1
  FROM public.assessment_options AS existing
  WHERE existing.course_id = c.id
    AND existing.is_legacy_default = true
);

ALTER TABLE public.assessment_options ENABLE ROW LEVEL SECURITY;
-- No public policies: all access remains server-side through the service role.

COMMIT;
