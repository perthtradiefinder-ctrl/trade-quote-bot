revoke all on function public.upsert_business_pricing_settings_v3(
  uuid,
  integer,
  integer,
  integer,
  numeric,
  integer,
  integer,
  numeric,
  numeric,
  numeric,
  numeric
) from public, anon;

grant execute on function public.upsert_business_pricing_settings_v3(
  uuid,
  integer,
  integer,
  integer,
  numeric,
  integer,
  integer,
  numeric,
  numeric,
  numeric,
  numeric
) to authenticated, service_role;
