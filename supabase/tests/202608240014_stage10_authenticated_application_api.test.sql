begin;

select plan(47);

insert into public.businesses (id, display_name)
values
  ('a1010101-0101-4101-8101-010101010101', 'Stage 10 Alpha'),
  ('a2020202-0202-4202-8202-020202020202', 'Stage 10 Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('a1010101-0101-4101-8101-010101010101', 'a1010101-aaaa-4aaa-8aaa-010101010101', 'owner'),
  ('a1010101-0101-4101-8101-010101010101', 'a1010101-bbbb-4bbb-8bbb-010101010102', 'admin'),
  ('a1010101-0101-4101-8101-010101010101', 'a1010101-cccc-4ccc-8ccc-010101010103', 'estimator'),
  ('a1010101-0101-4101-8101-010101010101', 'a1010101-dddd-4ddd-8ddd-010101010104', 'viewer'),
  ('a2020202-0202-4202-8202-020202020202', 'a2020202-aaaa-4aaa-8aaa-020202020202', 'owner');

insert into public.business_profiles (
  business_id, legal_name, gst_registered, gst_rate_basis_points,
  default_quote_valid_days, quote_number_prefix
)
values
  ('a1010101-0101-4101-8101-010101010101', 'Stage 10 Alpha Pty Ltd', true, 1000, 30, 'Q'),
  ('a2020202-0202-4202-8202-020202020202', 'Stage 10 Beta Pty Ltd', true, 1000, 30, 'B');

insert into public.business_pricing_settings (
  business_id, default_markup_basis_points, material_deposit_basis_points
)
values ('a1010101-0101-4101-8101-010101010101', 3000, 1000);

insert into public.price_book_items (
  id, business_id, item_code, item_name, item_type, unit_code,
  unit_cost_cents_ex_gst, unit_sell_cents_ex_gst,
  gst_applicable, default_waste_basis_points, current_version
)
values (
  'a1111111-1111-4111-8111-111111111111',
  'a1010101-0101-4101-8101-010101010101',
  'PAV-API', 'API Paver', 'material', 'm2', 3200, null, true, 1000, 1
);

insert into public.price_book_item_versions (
  business_id, item_id, version_number, item_code, item_name, item_type, unit_code,
  unit_cost_cents_ex_gst, unit_sell_cents_ex_gst, gst_applicable,
  default_waste_basis_points, is_active, changed_by_user_id
)
values (
  'a1010101-0101-4101-8101-010101010101',
  'a1111111-1111-4111-8111-111111111111', 1,
  'PAV-API', 'API Paver', 'material', 'm2', 3200, null, true, 1000, true,
  'a1010101-aaaa-4aaa-8aaa-010101010101'
);

create function pg_temp.stage10_calculation()
returns jsonb
language sql
immutable
as $$
  select $json$
  {
    "calculationVersion":"pricing-v1",
    "inputHash":"d5c0b9777849b0fd4aa209e14a1f0c1ff5e58ea6d872eb017d0180c67740cfc2",
    "inputSnapshot":{
      "businessId":"a1010101-0101-4101-8101-010101010101",
      "currencyCode":"AUD",
      "gstRegistered":true,
      "gstRateBasisPoints":1000,
      "defaultMarkupBasisPoints":3000,
      "depositBasisPoints":1000,
      "depositItemTypes":["material"],
      "lines":[{
        "lineId":"line-1","itemCode":"PAV-API","itemName":"API Paver",
        "itemType":"material","unitCode":"m2","quantity":"10",
        "pricingMode":"cost_plus","unitCostCentsExGst":3200,
        "unitSellCentsExGst":null,"wasteBasisPoints":1000,
        "markupBasisPoints":3000,"gstApplicable":true,
        "source":{"kind":"price_book_item_version","itemId":"a1111111-1111-4111-8111-111111111111","version":1}
      }]
    },
    "lines":[{
      "lineId":"line-1","itemCode":"PAV-API","itemName":"API Paver",
      "itemType":"material","unitCode":"m2","quantity":"10",
      "quantityMicrounits":"10000000","costQuantityMicrounits":"11000000",
      "pricingMode":"cost_plus","unitCostCentsExGst":3200,
      "unitSellCentsExGst":null,"wasteBasisPoints":1000,
      "markupBasisPoints":3000,"lineCostCentsExGst":35200,
      "lineSellCentsExGst":45760,"gstCents":4576,
      "lineTotalCentsIncGst":50336,"gstApplicable":true,
      "source":{"kind":"price_book_item_version","itemId":"a1111111-1111-4111-8111-111111111111","version":1}
    }],
    "subtotalCentsExGst":45760,"gstCents":4576,"totalCentsIncGst":50336,
    "depositCentsIncGst":5034,"totalCostCentsExGst":35200,
    "grossProfitCentsExGst":10560,"grossMarginBasisPoints":2308,
    "costStatus":"complete"
  }
  $json$::jsonb;
$$;

create function pg_temp.stage10_document()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'customerMessage', 'Supply and install paving.',
    'assumptions', jsonb_build_array('Clear access'),
    'internalNotes', jsonb_build_array('Reviewed on site'),
    'confirmationItems', '[]'::jsonb,
    'paymentTerms', 'Due within seven days',
    'validUntil', '2026-09-23',
    'quantitiesConfirmed', true
  );
$$;

grant execute on function pg_temp.stage10_calculation() to public;
grant execute on function pg_temp.stage10_document() to public;

select has_table('public', 'api_idempotency_keys', 'Idempotency ledger exists');
select ok((select relrowsecurity from pg_class where oid = 'public.api_idempotency_keys'::regclass), 'Idempotency ledger has RLS');
select ok((select relforcerowsecurity from pg_class where oid = 'public.api_idempotency_keys'::regclass), 'Idempotency ledger forces RLS');
select is((
  select count(*)::integer from pg_policies
  where schemaname = 'public'
    and tablename = 'api_idempotency_keys'
    and policyname = 'api_idempotency_keys_deny_authenticated'
    and permissive = 'RESTRICTIVE'
), 1, 'Idempotency ledger has an explicit restrictive client-deny policy');
select has_index('public', 'api_idempotency_keys', 'api_idempotency_keys_pkey', 'Idempotency key is tenant and actor scoped');
select has_index('public', 'api_idempotency_keys', 'api_idempotency_keys_business_created_idx', 'Idempotency cleanup has a business-led index');
select ok(not has_table_privilege('authenticated', 'public.api_idempotency_keys', 'select'), 'Clients cannot read idempotency records');
select ok(not has_table_privilege('authenticated', 'public.api_idempotency_keys', 'insert'), 'Clients cannot insert idempotency records directly');
select function_privs_are('public', 'api_upsert_customer', array['uuid','uuid','jsonb'], 'authenticated', array['EXECUTE'], 'Authenticated users can call customer RPC only');
select function_privs_are('public', 'api_upsert_job', array['uuid','uuid','jsonb'], 'authenticated', array['EXECUTE'], 'Authenticated users can call job RPC only');
select function_privs_are('public', 'api_create_quote_version', array['uuid','uuid','uuid','uuid','jsonb','jsonb'], 'authenticated', array['EXECUTE'], 'Authenticated users can call quote RPC only');
select ok(not has_function_privilege('anon', 'public.api_upsert_customer(uuid,uuid,jsonb)', 'execute'), 'Anonymous customer writes are denied');
select ok(not has_function_privilege('anon', 'public.api_upsert_job(uuid,uuid,jsonb)', 'execute'), 'Anonymous job writes are denied');
select ok(not has_function_privilege('anon', 'public.api_create_quote_version(uuid,uuid,uuid,uuid,jsonb,jsonb)', 'execute'), 'Anonymous quote writes are denied');
select is(
  private.request_hash(pg_temp.stage10_calculation() -> 'inputSnapshot'),
  'd5c0b9777849b0fd4aa209e14a1f0c1ff5e58ea6d872eb017d0180c67740cfc2',
  'PostgreSQL reproduces the pricing-v1 input hash exactly'
);

select set_config('request.jwt.claim.sub', 'a1010101-aaaa-4aaa-8aaa-010101010101', true);
set local role authenticated;

select lives_ok(
  $$select public.api_upsert_customer(
    'a1010101-0101-4101-8101-010101010101',
    'aa000001-0000-4000-8000-000000000001',
    '{"displayName":"Owner Customer","email":"OWNER@EXAMPLE.COM"}'::jsonb
  )$$,
  'Owner can create a customer'
);
select is((select count(*)::integer from public.customers), 1, 'Owner customer is created once');
select is((select email from public.customers), 'owner@example.com', 'Customer email is normalized');
select lives_ok(
  $$select public.api_upsert_customer(
    'a1010101-0101-4101-8101-010101010101',
    'aa000001-0000-4000-8000-000000000001',
    '{"displayName":"Owner Customer","email":"OWNER@EXAMPLE.COM"}'::jsonb
  )$$,
  'Duplicate customer button tap replays safely'
);
select is((select count(*)::integer from public.customers), 1, 'Duplicate customer tap creates no duplicate');
select throws_ok(
  $$select public.api_upsert_customer(
    'a1010101-0101-4101-8101-010101010101',
    'aa000001-0000-4000-8000-000000000001',
    '{"displayName":"Different Customer"}'::jsonb
  )$$,
  '22023',
  'Idempotency key was already used for another request',
  'Reusing an idempotency key for different input is rejected'
);
select is((select count(*)::integer from public.business_audit_events where action = 'customer.created'), 1, 'Idempotent replay does not duplicate audit events');

select set_config('request.jwt.claim.sub', 'a1010101-bbbb-4bbb-8bbb-010101010102', true);
select lives_ok(
  $$select public.api_upsert_customer(
    'a1010101-0101-4101-8101-010101010101',
    'aa000002-0000-4000-8000-000000000002',
    '{"displayName":"Admin Customer"}'::jsonb
  )$$,
  'Admin can create a customer'
);

select set_config('request.jwt.claim.sub', 'a1010101-cccc-4ccc-8ccc-010101010103', true);
select lives_ok(
  $$select public.api_upsert_customer(
    'a1010101-0101-4101-8101-010101010101',
    'aa000003-0000-4000-8000-000000000003',
    '{"displayName":"Estimator Customer"}'::jsonb
  )$$,
  'Estimator can create a customer'
);
select throws_ok(
  $$select public.api_upsert_customer(
    'a2020202-0202-4202-8202-020202020202',
    'aa000004-0000-4000-8000-000000000004',
    '{"displayName":"Cross Tenant"}'::jsonb
  )$$,
  '42501',
  'Customer write access is required',
  'Cross-tenant customer write fails'
);

select lives_ok(
  $$select public.api_upsert_job(
    'a1010101-0101-4101-8101-010101010101',
    'aa000005-0000-4000-8000-000000000005',
    jsonb_build_object(
      'customerId', (select id from public.customers where display_name = 'Owner Customer'),
      'label', 'Driveway paving'
    )
  )$$,
  'Estimator can create a job for the tenant customer'
);
select is((select count(*)::integer from public.jobs), 1, 'Job is created once');
select lives_ok(
  $$select public.api_upsert_job(
    'a1010101-0101-4101-8101-010101010101',
    'aa000005-0000-4000-8000-000000000005',
    jsonb_build_object(
      'customerId', (select id from public.customers where display_name = 'Owner Customer'),
      'label', 'Driveway paving'
    )
  )$$,
  'Duplicate job button tap replays safely'
);
select is((select count(*)::integer from public.jobs), 1, 'Duplicate job tap creates no duplicate');

select lives_ok(
  $$select public.api_create_quote_version(
    'a1010101-0101-4101-8101-010101010101',
    'aa000006-0000-4000-8000-000000000006',
    (select id from public.customers where display_name = 'Owner Customer'),
    (select id from public.jobs),
    pg_temp.stage10_calculation(),
    pg_temp.stage10_document()
  )$$,
  'Estimator creates an atomically validated quote version'
);
select is((select count(*)::integer from public.quotes), 1, 'Validated quote creates one quote container');
select is((select count(*)::integer from public.quote_versions), 1, 'Validated quote creates one immutable version');
select is((select count(*)::integer from public.pricing_calculation_snapshots), 1, 'Validated quote creates one immutable pricing snapshot');
select is((select total_cents_inc_gst from public.pricing_calculation_snapshots), 50336::bigint, 'Stored total is the PostgreSQL-validated integer-cent total');
select is((select deposit_cents_inc_gst from public.pricing_calculation_snapshots), 5034::bigint, 'Stored deposit is PostgreSQL rounded integer cents');
select lives_ok(
  $$select public.api_create_quote_version(
    'a1010101-0101-4101-8101-010101010101',
    'aa000006-0000-4000-8000-000000000006',
    (select id from public.customers where display_name = 'Owner Customer'),
    (select id from public.jobs),
    pg_temp.stage10_calculation(),
    pg_temp.stage10_document()
  )$$,
  'Duplicate quote button tap replays the saved response'
);
select is((select count(*)::integer from public.quote_versions), 1, 'Duplicate quote tap creates no second version');
select throws_ok(
  $$select count(*) from public.api_idempotency_keys$$,
  '42501',
  null,
  'Idempotency ledger remains inaccessible to authenticated clients'
);

select throws_ok(
  $$select public.api_create_quote_version(
    'a1010101-0101-4101-8101-010101010101',
    'aa000007-0000-4000-8000-000000000007',
    (select id from public.customers where display_name = 'Owner Customer'),
    (select id from public.jobs),
    jsonb_set(pg_temp.stage10_calculation(), '{totalCentsIncGst}', '99999'::jsonb),
    pg_temp.stage10_document()
  )$$,
  '22023',
  'Pricing calculation did not pass deterministic validation',
  'Tampered total is rejected atomically'
);
select is((select count(*)::integer from public.quote_versions), 1, 'Tampered total leaves no partial quote version');
select throws_ok(
  $$select public.api_create_quote_version(
    'a1010101-0101-4101-8101-010101010101',
    'aa000008-0000-4000-8000-000000000008',
    (select id from public.customers where display_name = 'Owner Customer'),
    (select id from public.jobs),
    jsonb_set(pg_temp.stage10_calculation(), '{inputSnapshot,lines,0,source,version}', '2'::jsonb),
    pg_temp.stage10_document()
  )$$,
  '22023',
  'Approved price-book version is required',
  'Tampered price-book version is rejected atomically'
);
select throws_ok(
  $$select public.api_create_quote_version(
    'a1010101-0101-4101-8101-010101010101',
    'aa000009-0000-4000-8000-000000000009',
    (select id from public.customers where display_name = 'Owner Customer'),
    (select id from public.jobs),
    pg_temp.stage10_calculation(),
    jsonb_set(pg_temp.stage10_document(), '{quantitiesConfirmed}', 'false'::jsonb)
  )$$,
  '22023',
  'Quote request is invalid',
  'Unconfirmed quantities cannot be calculated or saved'
);
select is((select count(*)::integer from public.pricing_calculation_snapshots), 1, 'Rejected quote requests leave no partial pricing snapshot');

select set_config('request.jwt.claim.sub', 'a1010101-dddd-4ddd-8ddd-010101010104', true);
select throws_ok(
  $$select public.api_upsert_customer(
    'a1010101-0101-4101-8101-010101010101',
    'aa000010-0000-4000-8000-000000000010',
    '{"displayName":"Viewer Customer"}'::jsonb
  )$$,
  '42501',
  'Customer write access is required',
  'Viewer remains read-only'
);

reset role;
select is((select count(*)::integer from public.api_idempotency_keys), 5, 'Only completed unique operations own idempotency records');
select is((
  select count(*)::integer from public.business_audit_events
  where business_id = 'a1010101-0101-4101-8101-010101010101'
    and action = 'quote.version_created'
), 1, 'Quote creation is audited once');
select is((
  select event_data ->> 'quantities_confirmed' from public.business_audit_events
  where business_id = 'a1010101-0101-4101-8101-010101010101'
    and action = 'quote.version_created'
), 'true', 'Quantity confirmation is auditable');

select * from finish();
rollback;
