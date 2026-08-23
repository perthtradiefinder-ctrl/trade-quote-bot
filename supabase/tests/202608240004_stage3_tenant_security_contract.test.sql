begin;

select plan(29);

insert into public.businesses (id, display_name, status)
values
  ('31111111-1111-4111-8111-111111111111', 'Stage 3 Alpha', 'active'),
  ('32222222-2222-4222-8222-222222222222', 'Stage 3 Beta', 'active'),
  ('33333333-3333-4333-8333-333333333333', 'Stage 3 Suspended', 'suspended');

insert into public.business_members (business_id, user_id, member_role, status)
values
  ('31111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('31111111-1111-4111-8111-111111111111', 'a2222222-2222-4222-8222-222222222222', 'estimator', 'active'),
  ('31111111-1111-4111-8111-111111111111', 'a3333333-3333-4333-8333-333333333333', 'viewer', 'active'),
  ('31111111-1111-4111-8111-111111111111', 'a4444444-4444-4444-8444-444444444444', 'admin', 'disabled'),
  ('32222222-2222-4222-8222-222222222222', 'b1111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('33333333-3333-4333-8333-333333333333', 'c1111111-1111-4111-8111-111111111111', 'owner', 'active');

create table public.stage3_tenant_security_fixture (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  note text not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index stage3_tenant_security_fixture_business_id_idx
  on public.stage3_tenant_security_fixture (business_id, id);

alter table public.stage3_tenant_security_fixture enable row level security;
alter table public.stage3_tenant_security_fixture force row level security;

create policy stage3_fixture_select_member
on public.stage3_tenant_security_fixture
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy stage3_fixture_insert_editor
on public.stage3_tenant_security_fixture
for insert to authenticated
with check ((select private.has_business_role(
  business_id,
  array['owner', 'admin', 'estimator']::text[]
)));

create policy stage3_fixture_update_editor
on public.stage3_tenant_security_fixture
for update to authenticated
using ((select private.has_business_role(
  business_id,
  array['owner', 'admin', 'estimator']::text[]
)))
with check ((select private.has_business_role(
  business_id,
  array['owner', 'admin', 'estimator']::text[]
)));

create policy stage3_fixture_delete_manager
on public.stage3_tenant_security_fixture
for delete to authenticated
using ((select private.can_manage_business(business_id)));

revoke all on table public.stage3_tenant_security_fixture from anon, authenticated;
grant select, delete on table public.stage3_tenant_security_fixture to authenticated;
grant insert (business_id, note) on table public.stage3_tenant_security_fixture to authenticated;
grant update (note) on table public.stage3_tenant_security_fixture to authenticated;

insert into public.stage3_tenant_security_fixture (id, business_id, note, created_by)
values
  (
    'f1111111-1111-4111-8111-111111111111',
    '31111111-1111-4111-8111-111111111111',
    'Alpha seed row',
    'a1111111-1111-4111-8111-111111111111'
  ),
  (
    'f2222222-2222-4222-8222-222222222222',
    '32222222-2222-4222-8222-222222222222',
    'Beta seed row',
    'b1111111-1111-4111-8111-111111111111'
  );

select ok(
  to_regprocedure('private.has_business_role(uuid,text[])') is not null,
  'Reusable business-role helper exists'
);
select has_table('public', 'stage3_tenant_security_fixture', 'Tenant fixture table exists');
select has_column(
  'public',
  'stage3_tenant_security_fixture',
  'business_id',
  'Tenant fixture has a business_id column'
);
select has_index(
  'public',
  'stage3_tenant_security_fixture',
  'stage3_tenant_security_fixture_business_id_idx',
  'Tenant fixture has a business-led index'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.stage3_tenant_security_fixture'::regclass),
  true,
  'Tenant fixture has RLS enabled'
);
select is(
  (select relforcerowsecurity from pg_class where oid = 'public.stage3_tenant_security_fixture'::regclass),
  true,
  'Tenant fixture has RLS forced'
);
select is(
  (select count(*)::integer from pg_policies where schemaname = 'public' and tablename = 'stage3_tenant_security_fixture'),
  4,
  'Tenant fixture has policies for all four operations'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select ok(
  private.has_business_role(
    '31111111-1111-4111-8111-111111111111',
    array['owner']::text[]
  ),
  'Owner role is recognized'
);
select ok(
  not private.has_business_role(
    '31111111-1111-4111-8111-111111111111',
    array['estimator']::text[]
  ),
  'A role outside the policy role set is denied'
);
select ok(
  not private.has_business_role(
    '31111111-1111-4111-8111-111111111111',
    array['superuser']::text[]
  ),
  'Unknown application roles fail closed'
);
select is(
  (select count(*)::integer from public.stage3_tenant_security_fixture),
  1,
  'Owner reads only their business rows'
);
select is(
  (select count(*)::integer from public.stage3_tenant_security_fixture where business_id = '32222222-2222-4222-8222-222222222222'),
  0,
  'Cross-business rows remain hidden'
);
select lives_ok(
  $$insert into public.stage3_tenant_security_fixture (business_id, note)
    values ('31111111-1111-4111-8111-111111111111', 'Owner insert')$$,
  'Owner can insert into their business'
);
select throws_ok(
  $$insert into public.stage3_tenant_security_fixture (business_id, note)
    values ('32222222-2222-4222-8222-222222222222', 'Cross-tenant insert')$$,
  '42501',
  null,
  'Cross-business inserts are denied'
);
select lives_ok(
  $$update public.stage3_tenant_security_fixture
    set note = 'Owner update'
    where id = 'f1111111-1111-4111-8111-111111111111'$$,
  'Owner can update an allowed column'
);
select throws_ok(
  $$update public.stage3_tenant_security_fixture
    set business_id = '32222222-2222-4222-8222-222222222222'
    where id = 'f1111111-1111-4111-8111-111111111111'$$,
  '42501',
  null,
  'Client grants prevent business_id reassignment'
);
select results_eq(
  $$with deleted as (
    delete from public.stage3_tenant_security_fixture
    where note = 'Owner insert'
    returning 1
  ) select count(*)::integer from deleted$$,
  $$values (1)$$,
  'Owner can delete from their business'
);

select set_config('request.jwt.claim.sub', 'a2222222-2222-4222-8222-222222222222', true);
select is(
  (select count(*)::integer from public.stage3_tenant_security_fixture),
  1,
  'Estimator can read their business rows'
);
select lives_ok(
  $$insert into public.stage3_tenant_security_fixture (business_id, note)
    values ('31111111-1111-4111-8111-111111111111', 'Estimator insert')$$,
  'Estimator can insert into their business'
);
select lives_ok(
  $$update public.stage3_tenant_security_fixture
    set note = 'Estimator update'
    where note = 'Estimator insert'$$,
  'Estimator can update an allowed column'
);
select results_eq(
  $$with deleted as (
    delete from public.stage3_tenant_security_fixture
    where note = 'Estimator update'
    returning 1
  ) select count(*)::integer from deleted$$,
  $$values (0)$$,
  'Estimator cannot delete tenant data'
);

select set_config('request.jwt.claim.sub', 'a3333333-3333-4333-8333-333333333333', true);
select is(
  (select count(*)::integer from public.stage3_tenant_security_fixture),
  2,
  'Viewer can read their business rows'
);
select throws_ok(
  $$insert into public.stage3_tenant_security_fixture (business_id, note)
    values ('31111111-1111-4111-8111-111111111111', 'Viewer insert')$$,
  '42501',
  null,
  'Viewer cannot insert tenant data'
);
select results_eq(
  $$with updated as (
    update public.stage3_tenant_security_fixture
    set note = 'Viewer update'
    where id = 'f1111111-1111-4111-8111-111111111111'
    returning 1
  ) select count(*)::integer from updated$$,
  $$values (0)$$,
  'Viewer cannot update tenant data'
);
select results_eq(
  $$with deleted as (
    delete from public.stage3_tenant_security_fixture
    where id = 'f1111111-1111-4111-8111-111111111111'
    returning 1
  ) select count(*)::integer from deleted$$,
  $$values (0)$$,
  'Viewer cannot delete tenant data'
);

select set_config('request.jwt.claim.sub', 'a4444444-4444-4444-8444-444444444444', true);
select ok(
  not private.has_business_role(
    '31111111-1111-4111-8111-111111111111',
    array['admin']::text[]
  ),
  'Disabled membership is denied'
);

select set_config('request.jwt.claim.sub', 'c1111111-1111-4111-8111-111111111111', true);
select ok(
  not private.has_business_role(
    '33333333-3333-4333-8333-333333333333',
    array['owner']::text[]
  ),
  'Suspended business is denied'
);

set local role anon;
select throws_ok(
  $$select count(*) from public.stage3_tenant_security_fixture$$,
  '42501',
  null,
  'Anonymous table access is denied'
);
select throws_ok(
  $$select public.create_business('Anonymous Business')$$,
  '42501',
  null,
  'Anonymous business creation RPC access is denied'
);

select * from finish();
rollback;
