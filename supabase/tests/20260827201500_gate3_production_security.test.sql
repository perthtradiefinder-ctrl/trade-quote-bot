begin;

select plan(14);

insert into public.businesses (id, display_name, status)
values
  ('71111111-1111-4111-8111-111111111111', 'Gate 3 Alpha', 'active'),
  ('72222222-2222-4222-8222-222222222222', 'Gate 3 Beta', 'active');

insert into public.business_members (business_id, user_id, member_role, status)
values
  ('71111111-1111-4111-8111-111111111111', '7a111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('72222222-2222-4222-8222-222222222222', '7b111111-1111-4111-8111-111111111111', 'owner', 'active');

select ok(
  not has_function_privilege(
    'anon',
    'public.upsert_business_pricing_settings_v3(uuid,integer,integer,integer,numeric,integer,integer,numeric,numeric,numeric,numeric)',
    'EXECUTE'
  ),
  'Anonymous users cannot execute pricing settings v3 RPC'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.upsert_business_pricing_settings_v3(uuid,integer,integer,integer,numeric,integer,integer,numeric,numeric,numeric,numeric)',
    'EXECUTE'
  ),
  'Authenticated users retain intended pricing settings v3 RPC access'
);

select is(
  (
    select count(*)::integer
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef
      and n.nspname in ('public', 'private')
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  0,
  'No application SECURITY DEFINER function is executable by anon'
);

select is(
  (
    select count(*)::integer
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not c.relrowsecurity
  ),
  0,
  'All public application tables have RLS enabled'
);

select is(
  (
    select count(*)::integer
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
  ),
  0,
  'Anon has no direct DML privilege on public application tables'
);

select is(
  (
    select count(*)::integer
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity
      and not exists (
        select 1 from pg_policies p
        where p.schemaname = n.nspname and p.tablename = c.relname
      )
      and has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
  ),
  0,
  'RLS-no-policy tables are not directly accessible to authenticated clients'
);

select is(
  (select count(*)::integer from storage.buckets where public),
  0,
  'All QuickQuote storage buckets are private'
);

select is(
  (
    select count(*)::integer
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and ('anon' = any(roles) or 'public' = any(roles))
  ),
  0,
  'Storage object policies are not granted to anon or public roles'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '7a111111-1111-4111-8111-111111111111', true);

select ok(
  private.ai_intake_path_has_role(
    '71111111-1111-4111-8111-111111111111/7a111111-1111-4111-8111-111111111111/73333333-3333-4333-8333-333333333333',
    array['owner','admin','estimator']::text[]
  ),
  'AI intake helper permits the active member in their own business path'
);

select ok(
  not private.ai_intake_path_has_role(
    '72222222-2222-4222-8222-222222222222/7a111111-1111-4111-8111-111111111111/73333333-3333-4333-8333-333333333333',
    array['owner','admin','estimator']::text[]
  ),
  'AI intake helper denies cross-business path substitution'
);

select ok(
  not private.ai_intake_path_has_role(
    '71111111-1111-4111-8111-111111111111/7b111111-1111-4111-8111-111111111111/73333333-3333-4333-8333-333333333333',
    array['owner','admin','estimator']::text[]
  ),
  'AI intake helper denies another user path in the same business'
);

select ok(
  private.supplier_import_path_has_role(
    '71111111-1111-4111-8111-111111111111/7a111111-1111-4111-8111-111111111111/74444444-4444-4444-8444-444444444444',
    array['owner','admin','estimator']::text[]
  ),
  'Supplier import helper permits the active member in their own business path'
);

select ok(
  not private.supplier_import_path_has_role(
    '72222222-2222-4222-8222-222222222222/7a111111-1111-4111-8111-111111111111/74444444-4444-4444-8444-444444444444',
    array['owner','admin','estimator']::text[]
  ),
  'Supplier import helper denies cross-business path substitution'
);

select ok(
  not private.supplier_import_path_has_role(
    '71111111-1111-4111-8111-111111111111/7b111111-1111-4111-8111-111111111111/74444444-4444-4444-8444-444444444444',
    array['owner','admin','estimator']::text[]
  ),
  'Supplier import helper denies another user path in the same business'
);

select * from finish();
rollback;
