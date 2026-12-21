-- 012: Persist each student's selected academic level and planned courses.
-- Course IDs are validated against active courses and their numeric course-code
-- level by the authenticated server route before every write.
BEGIN;

CREATE TABLE IF NOT EXISTS public.student_course_plans (
  student_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  selected_level integer NOT NULL
    CHECK (selected_level BETWEEN 100 AND 9900 AND selected_level % 100 = 0),
  planned_course_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(planned_course_ids) <= 100)
);

ALTER TABLE public.student_course_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_course_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.student_course_plans TO service_role;

COMMENT ON TABLE public.student_course_plans IS
  'Student-owned course plan; accessed only through authenticated server routes using service_role.';

COMMIT;
