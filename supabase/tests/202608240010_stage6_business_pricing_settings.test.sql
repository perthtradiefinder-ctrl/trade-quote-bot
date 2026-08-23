begin;

select plan(16);

insert into public.businesses (id, display_name)
values
  ('63333333-3333-4333-8333-333333333333', 'Stage 6 Settings Alpha'),
  ('64444444-4444-4444-8444-444444444444', 'Stage 6 Settings Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('63333333-3333-4333-8333-333333333333', '63333333-aaaa-4aaa-8aaa-333333333333', 'owner'),
  ('63333333-3333-4333-8333-333333333333', '63333333-bbbb-4bbb-8bbb-333333333334', 'estimator'),
  ('64444444-4444-4444-8444-444444444444', '64444444-aaaa-4aaa-8aaa-444444444444', 'owner');

select has_table('public', 'business_pricing_settings', 'Business pricing settings table exists');
select is(
  (select relrowsecurity from pg_class where oid = 'public.business_pricing_settings'::regclass),
  true,
  'Business pricing settings have RLS enabled'
);
select is(
  (select relforcerowsecurity from pg_class where oid = 'public.business_pricing_settings'::regclass),
  true,
  'Business pricing settings have RLS forced'
);
select ok(
  has_table_privilege('authenticated', 'public.business_pricing_settings', 'select'),
  'Authenticated members have pricing settings read privilege'
);
select ok(
  not has_table_privilege('authenticated', 'public.business_pricing_settings', 'insert'),
  'Authenticated clients have no direct settings insert privilege'
);

select set_config('request.jwt.claim.sub', '63333333-aaaa-4aaa-8aaa-333333333333', true);
set local role authenticated;
select lives_ok(
  $$select public.upsert_business_pricing_settings(
    '63333333-3333-4333-8333-333333333333',
    3000,
    2000
  )$$,
  'Owner can configure approved pricing inputs'
);
select is(
  (select default_markup_basis_points from public.business_pricing_settings),
  3000,
  'Configured default markup is stored as 30 percent'
);
select is(
  (select material_deposit_basis_points from public.business_pricing_settings),
  2000,
  'Configured material deposit is stored as 20 percent'
);
select is(
  (select count(*)::integer from public.business_audit_events where entity_type = 'business_pricing_settings'),
  1,
  'Pricing settings change is audited'
);
select throws_ok(
  $$update public.business_pricing_settings set default_markup_basis_points = 1$$,
  '42501',
  null,
  'Direct pricing settings updates are denied'
);
select throws_ok(
  $$select public.upsert_business_pricing_settings(
    '64444444-4444-4444-8444-444444444444',
    3000,
    0
  )$$,
  '42501',
  null,
  'Owner cannot configure another business pricing settings'
);

select set_config('request.jwt.claim.sub', '63333333-bbbb-4bbb-8bbb-333333333334', true);
select is(
  (select count(*)::integer from public.business_pricing_settings),
  1,
  'Estimator can read approved business pricing settings'
);
select throws_ok(
  $$select public.upsert_business_pricing_settings(
    '63333333-3333-4333-8333-333333333333',
    4000,
    0
  )$$,
  '42501',
  null,
  'Estimator cannot change business pricing settings'
);

select set_config('request.jwt.claim.sub', '63333333-aaaa-4aaa-8aaa-333333333333', true);
select throws_ok(
  $$select public.upsert_business_pricing_settings(
    '63333333-3333-4333-8333-333333333333',
    100001,
    0
  )$$,
  '22023',
  null,
  'Invalid markup settings are rejected'
);
select throws_ok(
  $$select public.upsert_business_pricing_settings(
    '63333333-3333-4333-8333-333333333333',
    3000,
    10001
  )$$,
  '22023',
  null,
  'Invalid deposit settings are rejected'
);

set local role anon;
select throws_ok(
  $$select public.upsert_business_pricing_settings(
    '63333333-3333-4333-8333-333333333333',
    3000,
    0
  )$$,
  '42501',
  null,
  'Anonymous pricing settings RPC access is denied'
);

select * from finish();
rollback;
