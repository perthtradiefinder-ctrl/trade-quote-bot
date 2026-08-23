begin;

select plan(19);

insert into public.businesses (id, display_name)
values
  ('61111111-1111-4111-8111-111111111111', 'Stage 6 Alpha'),
  ('62222222-2222-4222-8222-222222222222', 'Stage 6 Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('61111111-1111-4111-8111-111111111111', '61111111-aaaa-4aaa-8aaa-111111111111', 'owner'),
  ('62222222-2222-4222-8222-222222222222', '62222222-bbbb-4bbb-8bbb-222222222222', 'owner');

select has_table('public', 'pricing_calculation_snapshots', 'Pricing snapshot table exists');
select has_index(
  'public',
  'pricing_calculation_snapshots',
  'pricing_calculation_snapshots_business_created_idx',
  'Pricing snapshots have a business-led index'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.pricing_calculation_snapshots'::regclass),
  true,
  'Pricing snapshots have RLS enabled'
);
select is(
  (select relforcerowsecurity from pg_class where oid = 'public.pricing_calculation_snapshots'::regclass),
  true,
  'Pricing snapshots have RLS forced'
);
select ok(
  has_table_privilege('authenticated', 'public.pricing_calculation_snapshots', 'select'),
  'Authenticated members have snapshot read privilege'
);
select ok(
  not has_table_privilege('authenticated', 'public.pricing_calculation_snapshots', 'insert'),
  'Authenticated clients cannot insert snapshots'
);
select ok(
  not has_table_privilege('authenticated', 'public.pricing_calculation_snapshots', 'update'),
  'Authenticated clients cannot update snapshots'
);
select ok(
  not has_table_privilege('anon', 'public.pricing_calculation_snapshots', 'select'),
  'Anonymous clients cannot read snapshots'
);
select ok(
  has_table_privilege('service_role', 'public.pricing_calculation_snapshots', 'insert'),
  'Trusted server role can append snapshots'
);
select ok(
  not has_table_privilege('service_role', 'public.pricing_calculation_snapshots', 'update'),
  'Trusted server role cannot update snapshots'
);

set local role service_role;
select lives_ok(
  $$insert into public.pricing_calculation_snapshots (
    id,
    business_id,
    engine_version,
    input_hash,
    input_snapshot,
    output_snapshot,
    subtotal_cents_ex_gst,
    gst_cents,
    total_cents_inc_gst,
    deposit_cents_inc_gst,
    cost_status,
    total_cost_cents_ex_gst,
    gross_profit_cents_ex_gst,
    gross_margin_basis_points,
    created_by_user_id
  ) values (
    '6aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '61111111-1111-4111-8111-111111111111',
    'pricing-v1',
    repeat('a', 64),
    '{"businessId":"61111111-1111-4111-8111-111111111111"}'::jsonb,
    '{"totalCentsIncGst":50336}'::jsonb,
    45760,
    4576,
    50336,
    10067,
    'complete',
    35200,
    10560,
    2308,
    '61111111-aaaa-4aaa-8aaa-111111111111'
  )$$,
  'Trusted server role can append a valid pricing snapshot'
);
select throws_ok(
  $$update public.pricing_calculation_snapshots set gst_cents = 0$$,
  '42501',
  null,
  'Trusted server role cannot update an existing snapshot'
);
select throws_ok(
  $$delete from public.pricing_calculation_snapshots$$,
  '42501',
  null,
  'Trusted server role cannot delete an existing snapshot'
);

reset role;
select throws_ok(
  $$update public.pricing_calculation_snapshots set gst_cents = 0$$,
  '55000',
  'Pricing calculation snapshots are immutable',
  'Mutation trigger protects snapshots from privileged accidental updates'
);
select throws_ok(
  $$insert into public.pricing_calculation_snapshots (
    business_id,
    engine_version,
    input_hash,
    input_snapshot,
    output_snapshot,
    subtotal_cents_ex_gst,
    gst_cents,
    total_cents_inc_gst,
    cost_status,
    created_by_user_id
  ) values (
    '61111111-1111-4111-8111-111111111111',
    'pricing-v1',
    repeat('b', 64),
    '{}'::jsonb,
    '{}'::jsonb,
    100,
    10,
    999,
    'incomplete',
    '61111111-aaaa-4aaa-8aaa-111111111111'
  )$$,
  '23514',
  null,
  'Snapshot totals must reconcile'
);

select set_config('request.jwt.claim.sub', '61111111-aaaa-4aaa-8aaa-111111111111', true);
set local role authenticated;
select is(
  (select count(*)::integer from public.pricing_calculation_snapshots),
  1,
  'Member reads their business pricing snapshot'
);

select set_config('request.jwt.claim.sub', '62222222-bbbb-4bbb-8bbb-222222222222', true);
select is(
  (select count(*)::integer from public.pricing_calculation_snapshots),
  0,
  'Cross-business pricing snapshots remain hidden'
);
select throws_ok(
  $$insert into public.pricing_calculation_snapshots (
    business_id,
    engine_version,
    input_hash,
    input_snapshot,
    output_snapshot,
    subtotal_cents_ex_gst,
    gst_cents,
    total_cents_inc_gst,
    cost_status,
    created_by_user_id
  ) values (
    '62222222-2222-4222-8222-222222222222',
    'pricing-v1',
    repeat('c', 64),
    '{}'::jsonb,
    '{}'::jsonb,
    100,
    10,
    110,
    'incomplete',
    '62222222-bbbb-4bbb-8bbb-222222222222'
  )$$,
  '42501',
  null,
  'Authenticated clients cannot forge pricing snapshots'
);

set local role anon;
select throws_ok(
  $$select count(*) from public.pricing_calculation_snapshots$$,
  '42501',
  null,
  'Anonymous pricing snapshot access is denied'
);

select * from finish();
rollback;
