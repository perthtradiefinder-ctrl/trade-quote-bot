-- Stage 2 fix: allow authenticated users to evaluate private RLS helpers.
-- The private schema remains unexposed to the Data API; these grants are only
-- for policy evaluation and the helpers still check auth.uid().

grant usage on schema private to authenticated;
grant execute on function private.is_active_business_member(uuid) to authenticated;
grant execute on function private.can_manage_business(uuid) to authenticated;
