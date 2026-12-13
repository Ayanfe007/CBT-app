-- 007: Add profile-based application accounts and server-only auth support.
-- Non-destructive: leaves students, assignments, sessions, and results in place.
-- It copies legacy students into profiles with the SAME UUIDs; no exam rows/FKs
-- are changed in this migration. Run only after a fresh backup and reviewed checks.
-- Do NOT run 006_delete_test_data.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  full_name text NOT NULL,
  email text,
  password_hash text,
  legacy_pin_hash text,
  role text NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'admin')),
  is_active boolean NOT NULL DEFAULT true,
  session_version integer NOT NULL DEFAULT 0 CHECK (session_version >= 0),
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (username = lower(btrim(username))),
  CHECK (username !~ '[[:space:]]'),
  CHECK (char_length(username) BETWEEN 3 AND 30),
  CHECK (char_length(btrim(full_name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_uidx
  ON public.profiles (lower(email))
  WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS profiles_role_active_idx
  ON public.profiles (role, is_active);

CREATE TABLE IF NOT EXISTS public.auth_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  purpose text NOT NULL
    CHECK (purpose IN ('signup', 'password_reset', 'legacy_completion')),
  code_hash text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_otp_pending_email_purpose_idx
  ON public.auth_otp_challenges (lower(email), purpose, created_at DESC)
  WHERE consumed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS auth_otp_one_pending_email_purpose_uidx
  ON public.auth_otp_challenges (lower(email), purpose)
  WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS auth_otp_expiry_idx
  ON public.auth_otp_challenges (expires_at)
  WHERE consumed_at IS NULL;

-- key_hash must be an HMAC/hash of the rate-limit identity; never store raw IPs.
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  key_hash text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_limit_buckets_updated_idx
  ON public.rate_limit_buckets (updated_at);

CREATE TABLE IF NOT EXISTS public.app_settings (
  setting_key text PRIMARY KEY,
  setting_value jsonb NOT NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx
  ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_actor_created_idx
  ON public.audit_logs (actor_profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.test_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES public.test_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (rating IS NOT NULL OR nullif(btrim(comment), '') IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS test_feedback_course_created_idx
  ON public.test_feedback (course_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.save_test_feedback(
  p_session_id uuid,
  p_student_id uuid,
  p_rating smallint,
  p_comment text
)
RETURNS TABLE(
  feedback_id uuid,
  session_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comment text := nullif(pg_catalog.btrim(p_comment), '');
BEGIN
  IF p_rating IS NOT NULL AND p_rating NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5.';
  END IF;
  IF v_comment IS NOT NULL AND pg_catalog.char_length(v_comment) > 2000 THEN
    RAISE EXCEPTION 'Feedback comment is too long.';
  END IF;
  IF p_rating IS NULL AND v_comment IS NULL THEN
    RAISE EXCEPTION 'Provide a rating or comment.';
  END IF;

  RETURN QUERY
  INSERT INTO public.test_feedback AS existing (
    session_id, student_id, course_id, rating, comment, created_at, updated_at
  )
  SELECT s.id, s.student_id, s.course_id, p_rating, v_comment,
         pg_catalog.now(), pg_catalog.now()
  FROM public.test_sessions AS s
  WHERE s.id = p_session_id
    AND s.student_id = p_student_id
    AND s.submitted_at IS NOT NULL
  ON CONFLICT (session_id) DO UPDATE
  SET rating = EXCLUDED.rating,
      comment = EXCLUDED.comment,
      updated_at = pg_catalog.now()
  WHERE existing.student_id = p_student_id
  RETURNING existing.id, existing.session_id, existing.rating,
            existing.comment, existing.created_at, existing.updated_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Feedback is unavailable for this session.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.save_test_feedback(uuid, uuid, smallint, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_test_feedback(uuid, uuid, smallint, text)
  TO service_role;

-- Atomic admin time extension; no read/modify/write race between admins.
CREATE OR REPLACE FUNCTION public.extend_test_session_time(
  p_session_id uuid,
  p_minutes integer
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ends_at timestamptz;
BEGIN
  IF p_minutes IS NULL OR p_minutes NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Extension must be between 1 and 60 minutes.';
  END IF;

  UPDATE public.test_sessions
  SET ends_at = coalesce(ends_at, pg_catalog.now())
                + pg_catalog.make_interval(mins => p_minutes)
  WHERE id = p_session_id
    AND submitted_at IS NULL
  RETURNING ends_at INTO v_ends_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found or already submitted.';
  END IF;

  RETURN v_ends_at;
END;
$$;
REVOKE ALL ON FUNCTION public.extend_test_session_time(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extend_test_session_time(uuid, integer)
  TO service_role;

-- Atomic distributed fixed-window limiter. The caller supplies an HMAC digest,
-- not an IP address or email in plaintext.
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key_hash text,
  p_max_requests integer,
  p_window_seconds integer
)
RETURNS TABLE(allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_window_started_at timestamptz;
  v_request_count integer;
  v_blocked_until timestamptz;
BEGIN
  IF p_key_hash IS NULL OR p_key_hash = ''
     OR p_max_requests IS NULL OR p_max_requests < 1
     OR p_window_seconds IS NULL OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid rate-limit arguments.';
  END IF;

  INSERT INTO public.rate_limit_buckets AS existing (
    key_hash, window_started_at, request_count, blocked_until, updated_at
  ) VALUES (
    p_key_hash, v_now, 1, NULL, v_now
  )
  ON CONFLICT (key_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN existing.window_started_at
             + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
        THEN v_now
        ELSE existing.window_started_at
      END,
      request_count = CASE
        WHEN existing.window_started_at
             + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
        THEN 1
        WHEN existing.blocked_until IS NOT NULL AND existing.blocked_until > v_now
        THEN existing.request_count
        ELSE existing.request_count + 1
      END,
      blocked_until = CASE
        WHEN existing.window_started_at
             + pg_catalog.make_interval(secs => p_window_seconds) <= v_now
        THEN NULL
        WHEN existing.blocked_until IS NOT NULL AND existing.blocked_until > v_now
        THEN existing.blocked_until
        WHEN existing.request_count + 1 > p_max_requests
        THEN existing.window_started_at
             + pg_catalog.make_interval(secs => p_window_seconds)
        ELSE NULL
      END,
      updated_at = v_now
  RETURNING window_started_at, request_count, blocked_until
  INTO v_window_started_at, v_request_count, v_blocked_until;

  RETURN QUERY
  SELECT
    v_request_count <= p_max_requests
      AND (v_blocked_until IS NULL OR v_blocked_until <= v_now),
    GREATEST(0, p_max_requests - v_request_count),
    v_window_started_at + pg_catalog.make_interval(secs => p_window_seconds);
END;
$$;
REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer)
  TO service_role;

-- OTP issue/consume functions use the database clock and row locks to prevent
-- replay. Only a keyed code digest is stored; the raw code is mailed once.
CREATE OR REPLACE FUNCTION public.issue_auth_otp(
  p_email text,
  p_purpose text,
  p_code_hash text,
  p_profile_id uuid,
  p_ttl_seconds integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_now timestamptz := pg_catalog.now();
  v_email text;
BEGIN
  v_email := pg_catalog.lower(pg_catalog.btrim(p_email));
  IF v_email IS NULL OR v_email = '' OR p_code_hash IS NULL OR p_code_hash = ''
     OR p_purpose IS NULL
     OR p_purpose NOT IN ('signup', 'password_reset', 'legacy_completion')
     OR p_ttl_seconds IS NULL OR p_ttl_seconds NOT BETWEEN 60 AND 3600 THEN
    RAISE EXCEPTION 'Invalid OTP challenge arguments.';
  END IF;

  -- Serialize issue/replace for one normalized email and purpose so concurrent
  -- requests cannot leave multiple active challenges behind.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_email || ':' || p_purpose, 0)
  );

  UPDATE public.auth_otp_challenges
  SET consumed_at = v_now
  WHERE pg_catalog.lower(email) = v_email
    AND purpose = p_purpose
    AND consumed_at IS NULL;

  INSERT INTO public.auth_otp_challenges (
    profile_id, email, purpose, code_hash, expires_at, created_at
  ) VALUES (
    p_profile_id,
    v_email,
    p_purpose,
    p_code_hash,
    v_now + pg_catalog.make_interval(secs => p_ttl_seconds),
    v_now
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.issue_auth_otp(text, text, text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_auth_otp(text, text, text, uuid, integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.consume_auth_otp(
  p_email text,
  p_purpose text,
  p_code_hash text
)
RETURNS TABLE(is_valid boolean, profile_id uuid, challenge_id uuid, attempts_left integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_challenge public.auth_otp_challenges%ROWTYPE;
  v_now timestamptz := pg_catalog.now();
  v_next_attempt integer;
BEGIN
  SELECT challenge.*
  INTO v_challenge
  FROM public.auth_otp_challenges AS challenge
  WHERE pg_catalog.lower(challenge.email) = pg_catalog.lower(pg_catalog.btrim(p_email))
    AND challenge.purpose = p_purpose
    AND challenge.consumed_at IS NULL
  ORDER BY challenge.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::uuid, 0;
    RETURN;
  END IF;

  IF v_challenge.expires_at <= v_now OR v_challenge.attempt_count >= 5 THEN
    UPDATE public.auth_otp_challenges
    SET consumed_at = v_now
    WHERE id = v_challenge.id;
    RETURN QUERY SELECT false, NULL::uuid, v_challenge.id, 0;
    RETURN;
  END IF;

  IF p_code_hash IS NOT NULL AND v_challenge.code_hash = p_code_hash THEN
    UPDATE public.auth_otp_challenges
    SET consumed_at = v_now
    WHERE id = v_challenge.id;
    RETURN QUERY SELECT true, v_challenge.profile_id, v_challenge.id,
                        GREATEST(0, 5 - v_challenge.attempt_count);
    RETURN;
  END IF;

  v_next_attempt := v_challenge.attempt_count + 1;
  UPDATE public.auth_otp_challenges
  SET attempt_count = v_next_attempt,
      consumed_at = CASE WHEN v_next_attempt >= 5 THEN v_now ELSE NULL END
  WHERE id = v_challenge.id;

  RETURN QUERY SELECT false, NULL::uuid, v_challenge.id,
                      GREATEST(0, 5 - v_next_attempt);
END;
$$;
REVOKE ALL ON FUNCTION public.consume_auth_otp(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_auth_otp(text, text, text)
  TO service_role;

-- New profile signups also create a compatibility row in students so existing
-- assignment/session/result foreign keys remain valid during the cutover.
-- A random, undisclosed legacy PIN hash is stored only for schema compatibility;
-- new authentication uses profiles.password_hash.
CREATE OR REPLACE FUNCTION public.create_student_profile(
  p_username text,
  p_full_name text,
  p_email text,
  p_password_hash text,
  p_shadow_pin_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid := pg_catalog.gen_random_uuid();
  v_username text := pg_catalog.lower(pg_catalog.btrim(p_username));
  v_full_name text := pg_catalog.btrim(p_full_name);
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
  v_now timestamptz := pg_catalog.now();
BEGIN
  IF v_username IS NULL OR v_username !~ '^[^[:space:]]{3,30}$'
     OR v_full_name IS NULL OR v_full_name = ''
     OR v_email IS NULL OR v_email = ''
     OR p_password_hash IS NULL OR p_password_hash = ''
     OR p_shadow_pin_hash IS NULL OR p_shadow_pin_hash = '' THEN
    RAISE EXCEPTION 'Invalid student signup details.';
  END IF;

  INSERT INTO public.profiles (
    id, username, full_name, email, password_hash, legacy_pin_hash,
    role, is_active, email_verified_at, created_at, updated_at
  ) VALUES (
    v_id, v_username, v_full_name, v_email, p_password_hash, NULL,
    'student', true, v_now, v_now, v_now
  );

  INSERT INTO public.students (
    id, full_name, login_id, pin_hash, is_active, created_at
  ) VALUES (
    v_id, v_full_name, v_username, p_shadow_pin_hash, true, v_now
  );

  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_student_profile(text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_student_profile(text, text, text, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.complete_legacy_student_profile(
  p_profile_id uuid,
  p_email text,
  p_password_hash text
)
RETURNS TABLE(profile_id uuid, session_version integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
  v_now timestamptz := pg_catalog.now();
BEGIN
  IF p_profile_id IS NULL OR v_email IS NULL OR v_email = ''
     OR p_password_hash IS NULL OR p_password_hash = '' THEN
    RAISE EXCEPTION 'Invalid legacy completion details.';
  END IF;

  RETURN QUERY
  UPDATE public.profiles AS p
  SET email = v_email,
      password_hash = p_password_hash,
      legacy_pin_hash = NULL,
      email_verified_at = v_now,
      session_version = p.session_version + 1,
      updated_at = v_now
  WHERE p.id = p_profile_id
    AND p.role = 'student'
    AND p.is_active = true
    AND p.password_hash IS NULL
    AND p.legacy_pin_hash IS NOT NULL
  RETURNING p.id, p.session_version;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Legacy account is not eligible for completion.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_legacy_student_profile(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_legacy_student_profile(uuid, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.reset_profile_password(
  p_profile_id uuid,
  p_password_hash text
)
RETURNS TABLE(profile_id uuid, role text, session_version integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_profile_id IS NULL OR p_password_hash IS NULL OR p_password_hash = '' THEN
    RAISE EXCEPTION 'Invalid password reset details.';
  END IF;

  RETURN QUERY
  UPDATE public.profiles AS p
  SET password_hash = p_password_hash,
      session_version = p.session_version + 1,
      updated_at = pg_catalog.now()
  WHERE p.id = p_profile_id
    AND p.is_active = true
  RETURNING p.id, p.role, p.session_version;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account is not eligible for password reset.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.reset_profile_password(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_profile_password(uuid, text)
  TO service_role;

-- Admins may update an existing student profile but may not provision accounts.
-- Update both identity rows atomically so auth and exam FKs stay synchronized.
CREATE OR REPLACE FUNCTION public.admin_update_student_profile(
  p_profile_id uuid,
  p_full_name text,
  p_is_active boolean
)
RETURNS TABLE(profile_id uuid, username text, full_name text, is_active boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_username text;
  v_full_name text := pg_catalog.btrim(p_full_name);
BEGIN
  IF p_profile_id IS NULL
     OR v_full_name IS NULL
     OR pg_catalog.char_length(v_full_name) NOT BETWEEN 2 AND 120
     OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'Invalid student profile update.';
  END IF;

  UPDATE public.profiles AS profile
  SET full_name = v_full_name,
      is_active = p_is_active,
      session_version = profile.session_version + 1,
      updated_at = pg_catalog.now()
  WHERE profile.id = p_profile_id
    AND profile.role = 'student'
  RETURNING profile.username INTO v_username;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student profile not found.';
  END IF;

  UPDATE public.students AS student
  SET full_name = v_full_name,
      is_active = p_is_active
  WHERE student.id = p_profile_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student history row not found.';
  END IF;

  RETURN QUERY SELECT p_profile_id, v_username, v_full_name, p_is_active;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_student_profile(uuid, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_student_profile(uuid, text, boolean)
  TO service_role;

-- Hard deletion intentionally cascades through the existing students FKs to
-- assignments/sessions/results and their feedback. Keep the UI confirmation.
CREATE OR REPLACE FUNCTION public.admin_delete_student_profile(p_profile_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  IF p_profile_id IS NULL THEN
    RAISE EXCEPTION 'Invalid student profile ID.';
  END IF;

  DELETE FROM public.profiles AS profile
  WHERE profile.id = p_profile_id
    AND profile.role = 'student'
  RETURNING profile.id INTO v_profile_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student profile not found.';
  END IF;

  DELETE FROM public.students AS student
  WHERE student.id = v_profile_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student history row not found.';
  END IF;

  RETURN v_profile_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_student_profile(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_student_profile(uuid)
  TO service_role;

-- Refuse ambiguous legacy username data instead of silently changing accounts.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.students
    WHERE login_id IS NULL
       OR char_length(lower(btrim(login_id))) NOT BETWEEN 3 AND 30
       OR lower(btrim(login_id)) ~ '[[:space:]]'
       OR full_name IS NULL
       OR char_length(btrim(full_name)) = 0
  ) THEN
    RAISE EXCEPTION
      'Legacy student data has a blank/invalid username or name. Review those rows before copying profiles.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.students
    GROUP BY lower(btrim(login_id))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Legacy usernames collide after lowercase/trim normalization. Resolve them explicitly before copying profiles.';
  END IF;
END $$;

-- Same student IDs preserve the identity link used by existing history.
-- DO NOTHING makes this copy safe to re-run and avoids overwriting any newer
-- profile/email/password/role changes made after the initial copy.
INSERT INTO public.profiles (
  id,
  username,
  full_name,
  legacy_pin_hash,
  role,
  is_active,
  created_at
)
SELECT
  s.id,
  lower(btrim(s.login_id)),
  s.full_name,
  s.pin_hash,
  'student',
  coalesce(s.is_active, true),
  coalesce(s.created_at, now())
FROM public.students AS s
ON CONFLICT (id) DO NOTHING;

-- RLS is enabled with NO public/anon/authenticated policies. All access must be
-- performed by authorized server routes using the server-only service key.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_feedback ENABLE ROW LEVEL SECURITY;

-- Make the server-role access model explicit even if project default grants
-- differ. No browser-facing role receives table privileges or policies.
REVOKE ALL ON TABLE
  public.profiles,
  public.auth_otp_challenges,
  public.rate_limit_buckets,
  public.app_settings,
  public.audit_logs,
  public.test_feedback
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.auth_otp_challenges,
  public.rate_limit_buckets,
  public.app_settings,
  public.audit_logs,
  public.test_feedback
TO service_role;

COMMIT;
