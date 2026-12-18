-- 010: Restrict the timed-session creation RPC to the server service role.
-- Some Supabase projects grant new public-schema functions directly to anon and
-- authenticated by default, so revoke those explicit grants as well as PUBLIC.

REVOKE ALL ON FUNCTION public.create_assessment_test_session(
  uuid, uuid, uuid, text, text, text, integer, integer, integer, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_assessment_test_session(
  uuid, uuid, uuid, text, text, text, integer, integer, integer, jsonb
) TO service_role;
