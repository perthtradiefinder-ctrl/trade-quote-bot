begin;

select plan(18);

insert into public.businesses (id, display_name, status)
values
  ('91111111-1111-4111-8111-111111111111', 'Stage 9 Alpha', 'active'),
  ('92222222-2222-4222-8222-222222222222', 'Stage 9 Beta', 'active'),
  ('93333333-3333-4333-8333-333333333333', 'Stage 9 Suspended', 'suspended'),
  ('94444444-4444-4444-8444-444444444444', 'Stage 9 Disabled Membership', 'active');

insert into public.business_members (business_id, user_id, member_role, status)
values
  ('91111111-1111-4111-8111-111111111111', '91111111-aaaa-4111-8111-111111111111', 'owner', 'active'),
  ('92222222-2222-4222-8222-222222222222', '91111111-aaaa-4111-8111-111111111111', 'estimator', 'active'),
  ('92222222-2222-4222-8222-222222222222', '92222222-bbbb-4222-8222-222222222222', 'owner', 'active'),
  ('93333333-3333-4333-8333-333333333333', '91111111-aaaa-4111-8111-111111111111', 'owner', 'active'),
  ('94444444-4444-4444-8444-444444444444', '91111111-aaaa-4111-8111-111111111111', 'admin', 'disabled');

select ok(
  to_regprocedure('public.get_my_active_business_memberships()') is not null,
  'Active-membership RPC exists'
);
select function_lang_is(
  'public',
  'get_my_active_business_memberships',
  array[]::text[],
  'sql',
  'Active-membership RPC is SQL'
);
select volatility_is(
  'public',
  'get_my_active_business_memberships',
  array[]::text[],
  'stable',
  'Active-membership RPC is stable'
);
select isnt_definer(
  'public',
  'get_my_active_business_memberships',
  array[]::text[],
  'Active-membership RPC uses caller privileges'
);
select function_privs_are(
  'public',
  'get_my_active_business_memberships',
  array[]::text[],
  'anon',
  array[]::text[],
  'Anonymous role cannot execute the membership RPC'
);
select function_privs_are(
  'public',
  'get_my_active_business_memberships',
  array[]::text[],
  'authenticated',
  array['EXECUTE']::text[],
  'Authenticated role can execute the membership RPC'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '91111111-aaaa-4111-8111-111111111111', true);

select is(
  (select count(*)::integer from public.get_my_active_business_memberships()),
  2,
  'A multi-business user receives both active memberships'
);
select results_eq(
  $$select business_name, member_role
    from public.get_my_active_business_memberships()
    order by business_name$$,
  $$values ('Stage 9 Alpha'::text, 'owner'::text),
           ('Stage 9 Beta'::text, 'estimator'::text)$$,
  'Membership RPC returns the permitted names and roles in stable order'
);
select is(
  (select count(*)::integer
   from public.get_my_active_business_memberships()
   where business_id = '93333333-3333-4333-8333-333333333333'),
  0,
  'Suspended businesses are excluded'
);
select is(
  (select count(*)::integer
   from public.get_my_active_business_memberships()
   where business_id = '94444444-4444-4444-8444-444444444444'),
  0,
  'Disabled memberships are excluded'
);
select is(
  (select count(*)::integer
   from public.businesses
   where id = '94444444-4444-4444-8444-444444444444'),
  0,
  'Changing a requested business ID cannot reveal an unowned business'
);
select is(
  (select p.pronargs::integer
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'get_my_active_business_memberships'),
  0,
  'Membership RPC accepts no caller-supplied user or business identifier'
);
select ok(
  private.has_business_role(
    '91111111-1111-4111-8111-111111111111',
    array['owner']::text[]
  ),
  'Owner role remains authorized for the active business'
);
select ok(
  not private.has_business_role(
    '92222222-2222-4222-8222-222222222222',
    array['owner']::text[]
  ),
  'Estimator membership does not acquire owner access'
);

select set_config('request.jwt.claim.sub', '92222222-bbbb-4222-8222-222222222222', true);
select results_eq(
  $$select business_id, member_role
    from public.get_my_active_business_memberships()$$,
  $$values ('92222222-2222-4222-8222-222222222222'::uuid, 'owner'::text)$$,
  'A different owner receives only their own active membership'
);
select is(
  (select count(*)::integer
   from public.businesses
   where id = '91111111-1111-4111-8111-111111111111'),
  0,
  'The second owner cannot reveal the first business by ID'
);

set local role anon;
select throws_ok(
  $$select * from public.get_my_active_business_memberships()$$,
  '42501',
  null,
  'Signed-out callers cannot execute the membership RPC'
);
select throws_ok(
  $$select * from public.business_members$$,
  '42501',
  null,
  'Signed-out callers cannot read membership rows directly'
);

select * from finish();
rollback;
