-- Stage 1 preflight for the CSC319 CBT account migration.
-- Run in the Supabase SQL Editor BEFORE any application/schema migration.
-- This script creates immutable row-copy snapshots and read-only checks.
-- It does not update/delete/truncate/drop any source table or row.
--
-- IMPORTANT:
--   1. Export CSVs of students, test_sessions, test_results, and
--      course_assignments from the Supabase dashboard as a second backup.
--   2. Run this during a maintenance window with no exam in progress; otherwise
--      sessions/results could change after the backup snapshot.
--   3. If the dated backup tables already exist, the backup transaction aborts.
--      Do not drop them to rerun. Choose a new date suffix after preserving them.

-- PART A — Create dated snapshot tables in one consistent transaction.
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

DO $$
DECLARE
  source_name text;
  backup_name text;
BEGIN
  FOREACH source_name IN ARRAY ARRAY[
    'students', 'test_sessions', 'test_results', 'course_assignments'
  ] LOOP
    backup_name := source_name || '_backup_20261031';

    IF to_regclass(format('public.%I', source_name)) IS NULL THEN
      RAISE EXCEPTION 'Required source table public.% does not exist; no backup created', source_name;
    END IF;

    IF to_regclass(format('public.%I', backup_name)) IS NOT NULL THEN
      RAISE EXCEPTION 'Backup table public.% already exists; refusing to overwrite it', backup_name;
    END IF;
  END LOOP;
END $$;

CREATE TABLE public.students_backup_20261031 AS
  SELECT * FROM public.students;
CREATE TABLE public.test_sessions_backup_20261031 AS
  SELECT * FROM public.test_sessions;
CREATE TABLE public.test_results_backup_20261031 AS
  SELECT * FROM public.test_results;
CREATE TABLE public.course_assignments_backup_20261031 AS
  SELECT * FROM public.course_assignments;

COMMIT;

-- PART B — Row counts in live tables versus the dated snapshots.
-- Expected: every count_match is true. If not, stop and investigate.
SELECT table_name, source_rows, backup_rows, source_rows = backup_rows AS count_match
FROM (
  SELECT 'students'::text AS table_name,
         (SELECT count(*) FROM public.students)::bigint AS source_rows,
         (SELECT count(*) FROM public.students_backup_20261031)::bigint AS backup_rows
  UNION ALL
  SELECT 'test_sessions',
         (SELECT count(*) FROM public.test_sessions)::bigint,
         (SELECT count(*) FROM public.test_sessions_backup_20261031)::bigint
  UNION ALL
  SELECT 'test_results',
         (SELECT count(*) FROM public.test_results)::bigint,
         (SELECT count(*) FROM public.test_results_backup_20261031)::bigint
  UNION ALL
  SELECT 'course_assignments',
         (SELECT count(*) FROM public.course_assignments)::bigint,
         (SELECT count(*) FROM public.course_assignments_backup_20261031)::bigint
) AS row_counts
ORDER BY table_name;

-- PART C — Duplicate legacy usernames under the proposed case-insensitive rule.
-- Expected: zero rows. Do not choose a winner automatically if any are returned.
SELECT lower(login_id) AS normalized_username,
       count(*) AS row_count,
       array_agg(id ORDER BY id) AS student_ids,
       array_agg(login_id ORDER BY id) AS login_ids
FROM public.students
GROUP BY lower(login_id)
HAVING count(*) > 1
ORDER BY normalized_username;

-- PART D — Different login IDs that normalize to the same uppercase matric.
-- Normalization: remove whitespace, then uppercase. Expected: zero rows.
-- Do not merge or rename any colliding legacy records automatically.
SELECT upper(regexp_replace(btrim(login_id), '[[:space:]]+', '', 'g')) AS normalized_matric,
       count(*) AS row_count,
       array_agg(id ORDER BY id) AS student_ids,
       array_agg(login_id ORDER BY id) AS login_ids
FROM public.students
GROUP BY upper(regexp_replace(btrim(login_id), '[[:space:]]+', '', 'g'))
HAVING count(*) > 1
ORDER BY normalized_matric;

-- PART E — Orphan counts for all relevant existing relationships.
-- Expected: zero for every check. Any nonzero count blocks the FK migration.
SELECT check_name, orphan_count
FROM (
  SELECT 'test_sessions.student_id -> students.id'::text AS check_name,
         count(*)::bigint AS orphan_count
  FROM public.test_sessions ts
  LEFT JOIN public.students s ON s.id = ts.student_id
  WHERE s.id IS NULL
  UNION ALL
  SELECT 'test_sessions.course_id -> courses.id', count(*)::bigint
  FROM public.test_sessions ts
  LEFT JOIN public.courses c ON c.id = ts.course_id
  WHERE c.id IS NULL
  UNION ALL
  SELECT 'test_results.student_id -> students.id', count(*)::bigint
  FROM public.test_results tr
  LEFT JOIN public.students s ON s.id = tr.student_id
  WHERE s.id IS NULL
  UNION ALL
  SELECT 'test_results.session_id -> test_sessions.id', count(*)::bigint
  FROM public.test_results tr
  LEFT JOIN public.test_sessions ts ON ts.id = tr.session_id
  WHERE ts.id IS NULL
  UNION ALL
  SELECT 'test_results.course_id -> courses.id', count(*)::bigint
  FROM public.test_results tr
  LEFT JOIN public.courses c ON c.id = tr.course_id
  WHERE c.id IS NULL
  UNION ALL
  SELECT 'course_assignments.student_id -> students.id', count(*)::bigint
  FROM public.course_assignments ca
  LEFT JOIN public.students s ON s.id = ca.student_id
  WHERE s.id IS NULL
  UNION ALL
  SELECT 'course_assignments.course_id -> courses.id', count(*)::bigint
  FROM public.course_assignments ca
  LEFT JOIN public.courses c ON c.id = ca.course_id
  WHERE c.id IS NULL
) AS orphans
ORDER BY check_name;

-- PART F — Count and list in-progress sessions that appear stuck.
-- A row is flagged if it has no end time, has passed its end time plus remaining
-- pause allowance, or has exceeded the course inactivity/abandon threshold.
-- This is diagnostic only; it does not finalize or modify any session.
SELECT
  count(*) FILTER (WHERE ts.ends_at IS NULL) AS missing_ends_at,
  count(*) FILTER (
    WHERE ts.ends_at IS NOT NULL
      AND now() > ts.ends_at + make_interval(secs => greatest(
        0,
        coalesce(c.max_pause_minutes, 20) * 60 - coalesce(ts.paused_seconds, 0)
      ))
  ) AS past_effective_end,
  count(*) FILTER (
    WHERE coalesce(c.abandon_after_minutes, 60) > 0
      AND now() - coalesce(ts.last_heartbeat_at, ts.started_at, now())
          > make_interval(mins => coalesce(c.abandon_after_minutes, 60))
  ) AS past_inactivity_threshold,
  count(*) FILTER (
    WHERE ts.ends_at IS NULL
       OR (ts.ends_at IS NOT NULL AND now() > ts.ends_at + make_interval(secs => greatest(
            0,
            coalesce(c.max_pause_minutes, 20) * 60 - coalesce(ts.paused_seconds, 0)
          )))
       OR (coalesce(c.abandon_after_minutes, 60) > 0
           AND now() - coalesce(ts.last_heartbeat_at, ts.started_at, now())
               > make_interval(mins => coalesce(c.abandon_after_minutes, 60)))
  ) AS total_flagged_unsubmitted
FROM public.test_sessions ts
LEFT JOIN public.courses c ON c.id = ts.course_id
WHERE ts.submitted_at IS NULL;

SELECT ts.id,
       ts.student_id,
       ts.course_id,
       ts.started_at,
       ts.ends_at,
       ts.last_heartbeat_at,
       ts.paused_seconds,
       ts.submit_type,
       c.max_pause_minutes,
       c.abandon_after_minutes,
       (ts.ends_at IS NOT NULL AND now() > ts.ends_at + make_interval(secs => greatest(
         0,
         coalesce(c.max_pause_minutes, 20) * 60 - coalesce(ts.paused_seconds, 0)
       ))) AS past_effective_end,
       (coalesce(c.abandon_after_minutes, 60) > 0
        AND now() - coalesce(ts.last_heartbeat_at, ts.started_at, now())
            > make_interval(mins => coalesce(c.abandon_after_minutes, 60))) AS past_inactivity_threshold
FROM public.test_sessions ts
LEFT JOIN public.courses c ON c.id = ts.course_id
WHERE ts.submitted_at IS NULL
  AND (
    ts.ends_at IS NULL
    OR (ts.ends_at IS NOT NULL AND now() > ts.ends_at + make_interval(secs => greatest(
         0,
         coalesce(c.max_pause_minutes, 20) * 60 - coalesce(ts.paused_seconds, 0)
       )))
    OR (coalesce(c.abandon_after_minutes, 60) > 0
        AND now() - coalesce(ts.last_heartbeat_at, ts.started_at, now())
            > make_interval(mins => coalesce(c.abandon_after_minutes, 60)))
  )
ORDER BY ts.started_at NULLS FIRST;

-- Stop here and share the result grids before any migration is applied.
-- The dated tables are row snapshots; also retain the dashboard CSV exports.
