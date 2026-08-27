-- Stage 3: reusable tenant authorization and deny-by-default object privileges.
-- Product tables still belong to later stages; this migration defines their contract.

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

alter default privileges for role postgres in schema public, private
  revoke execute on functions from public, anon, authenticated;

-- Policies pass a fixed role array. The function rejects unknown roles so a typo
-- fails closed, and an inactive business blocks access even for active members.
create or replace function private.has_business_role(
  target_business_id uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and coalesce(cardinality(allowed_roles), 0) > 0
    and array_position(allowed_roles, null) is null
    and coalesce(
      allowed_roles <@ array['owner', 'admin', 'estimator', 'viewer']::text[],
      false
    )
    and exists (
      select 1
      from public.business_members member
      join public.businesses business on business.id = member.business_id
      where member.business_id = target_business_id
        and member.user_id = (select auth.uid())
        and member.status = 'active'
        and business.status = 'active'
        and member.member_role = any (allowed_roles)
    );
$$;

create or replace function private.is_active_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_business_role(
    target_business_id,
    array['owner', 'admin', 'estimator', 'viewer']::text[]
  );
$$;

create or replace function private.can_manage_business(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_business_role(
    target_business_id,
    array['owner', 'admin']::text[]
  );
$$;

revoke all on function private.has_business_role(uuid, text[]) from public;
revoke all on function private.is_active_business_member(uuid) from public;
revoke all on function private.can_manage_business(uuid) from public;
revoke all on function public.create_business(text) from anon;

grant execute on function private.has_business_role(uuid, text[]) to authenticated;
grant execute on function private.is_active_business_member(uuid) to authenticated;
grant execute on function private.can_manage_business(uuid) to authenticated;
