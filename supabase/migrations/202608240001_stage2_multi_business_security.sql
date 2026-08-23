-- Stage 2: core multi-business tenancy and database-enforced isolation.
-- This migration intentionally contains no quote, price-book or UI tables.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(trim(display_name)) between 2 and 120),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null,
  member_role text not null check (member_role in ('owner', 'admin', 'estimator', 'viewer')),
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists public.business_audit_events (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  actor_user_id uuid,
  action text not null check (char_length(trim(action)) between 3 and 120),
  entity_type text not null check (char_length(trim(entity_type)) between 2 and 80),
  entity_id text,
  event_data jsonb not null default '{}'::jsonb check (jsonb_typeof(event_data) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists business_members_user_business_idx
  on public.business_members (user_id, business_id)
  where status = 'active';

create index if not exists business_audit_events_business_created_idx
  on public.business_audit_events (business_id, created_at desc);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists businesses_set_updated_at on public.businesses;
create trigger businesses_set_updated_at
before update on public.businesses
for each row execute function private.set_updated_at();

drop trigger if exists business_members_set_updated_at on public.business_members;
create trigger business_members_set_updated_at
before update on public.business_members
for each row execute function private.set_updated_at();

-- SECURITY DEFINER avoids RLS recursion. It is deliberately private, stable,
-- schema-pinned and checks the authenticated caller rather than an input user.
create or replace function private.is_active_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members member
    where member.business_id = target_business_id
      and member.user_id = (select auth.uid())
      and member.status = 'active'
  );
$$;

create or replace function private.can_manage_business(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members member
    where member.business_id = target_business_id
      and member.user_id = (select auth.uid())
      and member.status = 'active'
      and member.member_role in ('owner', 'admin')
  );
$$;

-- The only direct business-creation path. It atomically creates an owner
-- membership and audit record. Direct client inserts into tenant tables stay denied.
create or replace function public.create_business(initial_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_business_id uuid;
  caller_id uuid := auth.uid();
  clean_name text := trim(initial_display_name);
begin
  if caller_id is null then
    raise exception 'Authentication is required to create a business';
  end if;

  if clean_name is null or char_length(clean_name) < 2 or char_length(clean_name) > 120 then
    raise exception 'Business display name must be between 2 and 120 characters';
  end if;

  insert into public.businesses (display_name)
  values (clean_name)
  returning id into new_business_id;

  insert into public.business_members (business_id, user_id, member_role, status)
  values (new_business_id, caller_id, 'owner', 'active');

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  )
  values (
    new_business_id, caller_id, 'business.created', 'business', new_business_id::text,
    jsonb_build_object('display_name', clean_name)
  );

  return new_business_id;
end;
$$;

revoke all on function private.set_updated_at() from public;
revoke all on function private.is_active_business_member(uuid) from public;
revoke all on function private.can_manage_business(uuid) from public;
revoke all on function public.create_business(text) from public;
grant execute on function public.create_business(text) to authenticated;

alter table public.businesses enable row level security;
alter table public.businesses force row level security;
alter table public.business_members enable row level security;
alter table public.business_members force row level security;
alter table public.business_audit_events enable row level security;
alter table public.business_audit_events force row level security;

drop policy if exists businesses_select_member on public.businesses;
create policy businesses_select_member on public.businesses
for select to authenticated
using ((select private.is_active_business_member(id)));

drop policy if exists businesses_update_manager on public.businesses;
create policy businesses_update_manager on public.businesses
for update to authenticated
using ((select private.can_manage_business(id)))
with check ((select private.can_manage_business(id)));

drop policy if exists business_members_select_member on public.business_members;
create policy business_members_select_member on public.business_members
for select to authenticated
using ((select private.is_active_business_member(business_id)));

drop policy if exists business_audit_events_select_member on public.business_audit_events;
create policy business_audit_events_select_member on public.business_audit_events
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.businesses from anon;
revoke all on table public.business_members from anon;
revoke all on table public.business_audit_events from anon;
revoke all on table public.businesses from authenticated;
revoke all on table public.business_members from authenticated;
revoke all on table public.business_audit_events from authenticated;

grant select on table public.businesses to authenticated;
grant update (display_name) on table public.businesses to authenticated;
grant select on table public.business_members to authenticated;
grant select on table public.business_audit_events to authenticated;
