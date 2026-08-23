-- Stage 2 fix: remove broad default table privileges from authenticated.
-- RLS controls rows; these grants control which table operations and columns
-- the Data API role can reach at all.

revoke all on table public.businesses from authenticated;
revoke all on table public.business_members from authenticated;
revoke all on table public.business_audit_events from authenticated;

grant select on table public.businesses to authenticated;
grant update (display_name) on table public.businesses to authenticated;
grant select on table public.business_members to authenticated;
grant select on table public.business_audit_events to authenticated;
