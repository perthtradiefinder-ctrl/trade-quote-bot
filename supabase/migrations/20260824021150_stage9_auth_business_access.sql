-- Stage 9: authenticated business-access read boundary.
-- Supabase Auth owns sessions; PostgreSQL remains authoritative for tenant access.

create or replace function public.get_my_active_business_memberships()
returns table (
  business_id uuid,
  business_name text,
  member_role text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    member.business_id,
    business.display_name as business_name,
    member.member_role
  from public.business_members member
  join public.businesses business on business.id = member.business_id
  where member.user_id = (select auth.uid())
    and member.status = 'active'
    and business.status = 'active'
  order by lower(business.display_name), member.business_id;
$$;

revoke all on function public.get_my_active_business_memberships() from public, anon;
grant execute on function public.get_my_active_business_memberships() to authenticated;
