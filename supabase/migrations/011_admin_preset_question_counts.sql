-- 011: Make Exam/Test preset question counts administrator-controlled.
-- Additive and idempotent. Custom Time remains student-selectable within the
-- existing minimum, maximum, course cap, and available question pool.
-- Migrations 009 and 010 are already applied; do not rerun them.

BEGIN;

ALTER TABLE public.assessment_options
  ADD COLUMN IF NOT EXISTS exam_mode_question_count integer,
  ADD COLUMN IF NOT EXISTS test_mode_question_count integer;

-- Backfill existing options with the largest count that fits the old admin
-- caps and current pool. If there are too few questions for the old minimum,
-- the start endpoint will report the invalid setup instead of deleting data.
WITH course_pools AS (
  SELECT
    c.id AS course_id,
    c.questions_per_test,
    count(q.id)::integer AS pool_count
  FROM public.courses AS c
  LEFT JOIN public.questions AS q ON q.course_id = c.id
  GROUP BY c.id, c.questions_per_test
),
backfill_counts AS (
  SELECT
    a.id AS assessment_id,
    GREATEST(
      a.minimum_questions + 1,
      LEAST(
        COALESCE(NULLIF(cp.questions_per_test, 0), cp.pool_count),
        COALESCE(a.maximum_questions, cp.pool_count),
        cp.pool_count
      )
    )::integer AS preset_count
  FROM public.assessment_options AS a
  JOIN course_pools AS cp ON cp.course_id = a.course_id
)
UPDATE public.assessment_options AS a
SET
  exam_mode_question_count = COALESCE(a.exam_mode_question_count, b.preset_count),
  test_mode_question_count = COALESCE(a.test_mode_question_count, b.preset_count)
FROM backfill_counts AS b
WHERE b.assessment_id = a.id
  AND (a.exam_mode_question_count IS NULL OR a.test_mode_question_count IS NULL);

-- Defaults keep older app instances able to create an option during a rolling
-- deploy. The updated admin API validates mode counts against its full settings.
ALTER TABLE public.assessment_options
  ALTER COLUMN exam_mode_question_count SET DEFAULT 1,
  ALTER COLUMN test_mode_question_count SET DEFAULT 1,
  ALTER COLUMN exam_mode_question_count SET NOT NULL,
  ALTER COLUMN test_mode_question_count SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'assessment_options_exam_mode_question_count_positive_check'
      AND conrelid = 'public.assessment_options'::regclass
  ) THEN
    ALTER TABLE public.assessment_options
      ADD CONSTRAINT assessment_options_exam_mode_question_count_positive_check
      CHECK (exam_mode_question_count > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'assessment_options_test_mode_question_count_positive_check'
      AND conrelid = 'public.assessment_options'::regclass
  ) THEN
    ALTER TABLE public.assessment_options
      ADD CONSTRAINT assessment_options_test_mode_question_count_positive_check
      CHECK (test_mode_question_count > 0);
  END IF;
END;
$$;

COMMIT;
