-- TEMPLATE ONLY. Do not run until migration 007 has been reviewed and applied.
-- Replace every placeholder, execute only in the intended Supabase project, and
-- keep the filled copy out of Git and shared logs. No default admin is created.
-- Generate password_hash locally with bcryptjs (cost 12); never store plaintext.

BEGIN;

DO $seed_admin$
DECLARE
  v_username text := 'REPLACE_WITH_LOWERCASE_USERNAME';
  v_full_name text := 'REPLACE_WITH_ADMIN_NAME';
  v_email text := 'REPLACE_WITH_VERIFIED_EMAIL';
  v_password_hash text := 'REPLACE_WITH_BCRYPTJS_COST_12_HASH';
BEGIN
  IF v_username LIKE 'REPLACE_%'
     OR v_full_name LIKE 'REPLACE_%'
     OR v_email LIKE 'REPLACE_%'
     OR v_password_hash LIKE 'REPLACE_%'
     OR v_password_hash !~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$' THEN
    RAISE EXCEPTION 'Replace all placeholders with validated admin values before running.';
  END IF;

  INSERT INTO public.profiles (
    username,
    full_name,
    email,
    password_hash,
    role,
    is_active,
    session_version,
    email_verified_at,
    created_at,
    updated_at
  ) VALUES (
    pg_catalog.lower(pg_catalog.btrim(v_username)),
    pg_catalog.btrim(v_full_name),
    pg_catalog.lower(pg_catalog.btrim(v_email)),
    v_password_hash,
    'admin',
    true,
    0,
    pg_catalog.now(),
    pg_catalog.now(),
    pg_catalog.now()
  );
END;
$seed_admin$;

COMMIT;
