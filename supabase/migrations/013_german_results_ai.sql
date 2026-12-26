-- 013: German fill-in questions, saved review snapshots, and AI explanation storage.
-- Run this file manually in the Supabase SQL Editor. It is intentionally not
-- applied by the application or by this assistant.
--
-- Existing question rows are classified as MCQ. Existing result rows are kept;
-- review_json remains NULL for legacy attempts. Student/browser access remains
-- server-mediated: the application uses its signed profile cookie plus
-- verifyStudentSession, not Supabase Auth / auth.uid(). No client RLS policies
-- are added; server routes must perform explicit ownership checks.

BEGIN;

-- Keep the question type explicit while preserving every existing question.
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS question_type text;

UPDATE public.questions
SET question_type = 'mcq'
WHERE question_type IS NULL;

ALTER TABLE public.questions
  ALTER COLUMN question_type SET DEFAULT 'mcq',
  ALTER COLUMN question_type SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.questions'::regclass
      AND conname = 'questions_question_type_check'
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_question_type_check
      CHECK (question_type IN ('mcq', 'german'));
  END IF;
END;
$$;

-- The old A-D check is incompatible with German answer text. Drop only CHECK
-- constraints whose definitions reference correct_option, then widen the
-- existing fixed-width character column to text without changing its values.
DO $$
DECLARE
  check_constraint record;
BEGIN
  FOR check_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.questions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%correct_option%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.questions DROP CONSTRAINT %I',
      check_constraint.conname
    );
  END LOOP;
END;
$$;

ALTER TABLE public.questions
  ALTER COLUMN option_a DROP NOT NULL,
  ALTER COLUMN option_b DROP NOT NULL,
  ALTER COLUMN option_c DROP NOT NULL,
  ALTER COLUMN option_d DROP NOT NULL,
  ALTER COLUMN correct_option TYPE text
    USING btrim(correct_option::text);

-- Nullable for old attempts: the review UI can fall back to legacy session data.
ALTER TABLE public.test_results
  ADD COLUMN IF NOT EXISTS review_json jsonb;

-- Successful, non-empty explanations are cached per question and normalized
-- answer. The application uses the literal key "blank" for an empty response.
CREATE TABLE IF NOT EXISTS public.question_explanations (
  question_id uuid NOT NULL
    REFERENCES public.questions(id) ON DELETE CASCADE,
  normalized_answer text NOT NULL,
  explanation text NOT NULL,
  model text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_explanations_nonempty_explanation_check
    CHECK (char_length(btrim(explanation)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS question_explanations_question_answer_uidx
  ON public.question_explanations (question_id, normalized_answer);

-- Audit rows for actual AI explanation-generation attempts. Rate limiting uses
-- the existing atomic consume_rate_limit RPC and rate_limit_buckets table.
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL
    REFERENCES public.students(id) ON DELETE CASCADE,
  result_id uuid
    REFERENCES public.test_results(id) ON DELETE SET NULL,
  question_id uuid
    REFERENCES public.questions(id) ON DELETE SET NULL,
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_usage_student_created_at_idx
  ON public.ai_usage (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_result_id_idx
  ON public.ai_usage (result_id)
  WHERE result_id IS NOT NULL;

-- This application deliberately uses server-side API routes with the service
-- role. Keep RLS enabled and remove direct anon/authenticated table access;
-- ownership checks belong in the authenticated API handlers because auth.uid()
-- is not populated by the application's custom signed-cookie session.
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_explanations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE
  public.questions,
  public.test_results,
  public.question_explanations,
  public.ai_usage
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.questions,
  public.test_results,
  public.question_explanations,
  public.ai_usage
TO service_role;

COMMENT ON TABLE public.question_explanations IS
  'Server-only cache keyed by question_id and normalized_answer; invalidate rows when the question is edited.';
COMMENT ON TABLE public.ai_usage IS
  'Server-only audit of AI explanation-generation attempts. Per-student rate limiting uses consume_rate_limit.';

COMMIT;
