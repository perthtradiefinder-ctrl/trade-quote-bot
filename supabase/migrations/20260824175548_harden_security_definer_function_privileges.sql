DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS fn
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.fn);
  END LOOP;
END $do$;

-- Service-only callbacks / privileged worker functions.
REVOKE EXECUTE ON FUNCTION public.api_complete_ai_intake(uuid,uuid,text,text,jsonb,text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.api_fail_ai_intake(uuid,uuid,text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.api_complete_quote_delivery(uuid,uuid,text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.api_fail_quote_delivery(uuid,uuid,text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_check_api_rate_limit(text,text,integer,integer) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_claim_xero_oauth_state(text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_claim_xero_sync(uuid,uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_complete_xero_sync(uuid,uuid,uuid,uuid,text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_fail_xero_sync(uuid,uuid,text,timestamptz,boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_store_xero_connection(uuid,uuid,uuid,text,text,text[],text,text,timestamptz) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.service_update_xero_tokens(uuid,uuid,integer,text,text,timestamptz) FROM authenticated;

-- Public quote-token functions are invoked only by trusted server-side code, not directly by browsers.
REVOKE EXECUTE ON FUNCTION public.api_get_public_quote_by_token(text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.api_accept_public_quote_by_token(text,text,text,boolean) FROM authenticated;