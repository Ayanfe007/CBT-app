-- SAFE APPLICATION ROLLBACK / CIRCUIT BREAKER for migration 007.
-- Preconditions: first deploy the previously reviewed application version.
-- This revokes the new app's service-role access to profile auth/OTP/feedback;
-- it intentionally does NOT DROP tables/functions or modify legacy students,
-- assignments, sessions, results, or feedback data. New signups are retained.
-- Review before use. Re-enabling requires restoring grants from migration 007.

BEGIN;

REVOKE EXECUTE ON FUNCTION public.issue_auth_otp(text, text, text, uuid, integer)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.consume_auth_otp(text, text, text)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.create_student_profile(text, text, text, text, text)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.complete_legacy_student_profile(uuid, text, text)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.reset_profile_password(uuid, text)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.admin_update_student_profile(uuid, text, boolean)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.admin_delete_student_profile(uuid)
  FROM service_role;
REVOKE EXECUTE ON FUNCTION public.save_test_feedback(uuid, uuid, smallint, text)
  FROM service_role;

REVOKE ALL ON TABLE
  public.profiles,
  public.auth_otp_challenges,
  public.rate_limit_buckets,
  public.app_settings,
  public.audit_logs,
  public.test_feedback
FROM service_role;

COMMIT;
