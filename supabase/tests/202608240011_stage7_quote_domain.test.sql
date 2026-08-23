begin;

select plan(58);

insert into public.businesses (id, display_name)
values
  ('71111111-1111-4111-8111-111111111111', 'Stage 7 Alpha'),
  ('72222222-2222-4222-8222-222222222222', 'Stage 7 Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('71111111-1111-4111-8111-111111111111', '71111111-aaaa-4aaa-8aaa-111111111111', 'owner'),
  ('71111111-1111-4111-8111-111111111111', '71111111-bbbb-4bbb-8bbb-111111111112', 'estimator'),
  ('71111111-1111-4111-8111-111111111111', '71111111-cccc-4ccc-8ccc-111111111113', 'viewer'),
  ('72222222-2222-4222-8222-222222222222', '72222222-aaaa-4aaa-8aaa-222222222222', 'owner');

insert into public.business_profiles (
  business_id, legal_name, gst_registered, gst_rate_basis_points,
  default_quote_valid_days, quote_number_prefix
)
values
  ('71111111-1111-4111-8111-111111111111', 'Stage 7 Alpha Pty Ltd', true, 1000, 30, 'Q'),
  ('72222222-2222-4222-8222-222222222222', 'Stage 7 Beta Pty Ltd', true, 1000, 30, 'B');

insert into public.business_pricing_settings (
  business_id, default_markup_basis_points, material_deposit_basis_points
)
values ('71111111-1111-4111-8111-111111111111', 3000, 0);

insert into public.price_book_items (
  id, business_id, item_code, item_name, item_type, unit_code,
  unit_cost_cents_ex_gst, unit_sell_cents_ex_gst,
  gst_applicable, default_waste_basis_points, current_version
)
values (
  '7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '71111111-1111-4111-8111-111111111111',
  'PAV-001',
  'Concrete paver',
  'material',
  'm2',
  3200,
  null,
  true,
  1000,
  1
);

insert into public.price_book_item_versions (
  business_id, item_id, version_number, item_code, item_name, item_type, unit_code,
  unit_cost_cents_ex_gst, unit_sell_cents_ex_gst, gst_applicable,
  default_waste_basis_points, is_active, changed_by_user_id
)
values (
  '71111111-1111-4111-8111-111111111111',
  '7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  1,
  'PAV-001',
  'Concrete paver',
  'material',
  'm2',
  3200,
  null,
  true,
  1000,
  true,
  '71111111-aaaa-4aaa-8aaa-111111111111'
);

create function pg_temp.stage7_calculation(
  p_business_id uuid,
  p_hash_character text default 'a',
  p_subtotal bigint default 45760
)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'calculationVersion', 'pricing-v1',
    'inputHash', repeat(p_hash_character, 64),
    'inputSnapshot', jsonb_build_object(
      'businessId', p_business_id,
      'currencyCode', 'AUD',
      'gstRegistered', true,
      'gstRateBasisPoints', 1000,
      'defaultMarkupBasisPoints', 3000,
      'depositBasisPoints', 0,
      'depositItemTypes', jsonb_build_array('material'),
      'lines', jsonb_build_array(jsonb_build_object(
        'lineId', 'line-1',
        'itemCode', 'PAV-001',
        'itemName', 'Concrete paver',
        'itemType', 'material',
        'unitCode', 'm2',
        'quantity', '10',
        'pricingMode', 'cost_plus',
        'unitCostCentsExGst', 3200,
        'unitSellCentsExGst', null,
        'wasteBasisPoints', 1000,
        'markupBasisPoints', 3000,
        'gstApplicable', true,
        'source', jsonb_build_object(
          'kind', 'price_book_item_version',
          'itemId', '7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'version', 1
        )
      ))
    ),
    'lines', jsonb_build_array(jsonb_build_object(
      'lineId', 'line-1',
      'itemCode', 'PAV-001',
      'itemName', 'Concrete paver',
      'itemType', 'material',
      'unitCode', 'm2',
      'quantity', '10',
      'quantityMicrounits', '10000000',
      'costQuantityMicrounits', '11000000',
      'pricingMode', 'cost_plus',
      'unitCostCentsExGst', 3200,
      'unitSellCentsExGst', null,
      'wasteBasisPoints', 1000,
      'markupBasisPoints', 3000,
      'lineCostCentsExGst', 35200,
      'lineSellCentsExGst', 45760,
      'gstCents', 4576,
      'lineTotalCentsIncGst', 50336,
      'gstApplicable', true,
      'source', jsonb_build_object(
        'kind', 'price_book_item_version',
        'itemId', '7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'version', 1
      )
    )),
    'subtotalCentsExGst', p_subtotal,
    'gstCents', 4576,
    'totalCentsIncGst', p_subtotal + 4576,
    'depositCentsIncGst', 0,
    'totalCostCentsExGst', 35200,
    'grossProfitCentsExGst', p_subtotal - 35200,
    'grossMarginBasisPoints', 2308,
    'costStatus', 'complete'
  );
$$;

create function pg_temp.stage7_document()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'customerMessage', 'Supply and install paving.',
    'assumptions', jsonb_build_array('Clear access'),
    'internalNotes', jsonb_build_array('Contractor review complete'),
    'confirmationItems', '[]'::jsonb,
    'paymentTerms', 'Due within seven days',
    'validUntil', '2026-09-23'
  );
$$;

grant execute on function pg_temp.stage7_calculation(uuid, text, bigint) to public;
grant execute on function pg_temp.stage7_document() to public;

select has_table('public', 'customers', 'Customers table exists');
select has_table('public', 'jobs', 'Jobs table exists');
select has_table('public', 'quotes', 'Quotes table exists');
select has_table('public', 'quote_versions', 'Quote versions table exists');
select has_table('public', 'quote_version_lines', 'Quote version lines table exists');
select has_table('public', 'quote_acceptances', 'Quote acceptances table exists');
select has_index('public', 'customers', 'customers_business_external_uidx', 'Customer external IDs are tenant unique');
select has_index('public', 'jobs', 'jobs_business_external_uidx', 'Job external IDs are tenant unique');
select has_index('public', 'quotes', 'quotes_business_status_updated_idx', 'Quotes have a business-led status index');
select has_index('public', 'quote_versions', 'quote_versions_business_snapshot_idx', 'Quote snapshot foreign keys are indexed');
select has_index('public', 'quote_version_lines', 'quote_version_lines_business_price_version_idx', 'Line price-version foreign keys are indexed');
select has_index('public', 'quote_acceptances', 'quote_acceptances_business_quote_idx', 'Acceptance quote foreign keys are indexed');
select has_index('public', 'quote_acceptances', 'quote_acceptances_business_version_idx', 'Acceptance version foreign keys are indexed');
select is(
  (select count(*)::integer from pg_class where oid in (
    'public.customers'::regclass,
    'public.jobs'::regclass,
    'public.quotes'::regclass,
    'public.quote_versions'::regclass,
    'public.quote_version_lines'::regclass,
    'public.quote_acceptances'::regclass
  ) and relrowsecurity),
  6,
  'All Stage 7 tables have RLS enabled'
);
select is(
  (select count(*)::integer from pg_class where oid in (
    'public.customers'::regclass,
    'public.jobs'::regclass,
    'public.quotes'::regclass,
    'public.quote_versions'::regclass,
    'public.quote_version_lines'::regclass,
    'public.quote_acceptances'::regclass
  ) and relforcerowsecurity),
  6,
  'All Stage 7 tables have RLS forced'
);
select ok(has_table_privilege('authenticated', 'public.quotes', 'select'), 'Members have quote read privilege');
select ok(not has_table_privilege('authenticated', 'public.quotes', 'insert'), 'Clients have no direct quote insert privilege');
select ok(has_table_privilege('service_role', 'public.quote_versions', 'insert'), 'Trusted server can append quote versions');
select ok(not has_table_privilege('service_role', 'public.quote_versions', 'update'), 'Trusted server cannot update quote versions');
select ok(not has_table_privilege('anon', 'public.customers', 'select'), 'Anonymous customer access is denied');

set local role service_role;

select is(
  (public.get_business_quote_context('71111111-1111-4111-8111-111111111111') ->> 'businessId')::uuid,
  '71111111-1111-4111-8111-111111111111'::uuid,
  'Trusted server loads the requested business context'
);
select is(
  (public.get_business_quote_context('71111111-1111-4111-8111-111111111111') ->> 'defaultMarkupBasisPoints')::integer,
  3000,
  'Business context returns the approved markup'
);
select is(
  jsonb_array_length(public.get_business_quote_context('71111111-1111-4111-8111-111111111111') -> 'items'),
  1,
  'Business context returns the current active price-book version'
);

select lives_ok(
  $$select public.persist_quote_draft(
    '71111111-1111-4111-8111-111111111111',
    '{"displayName":"Alice Customer","externalSource":"telegram_google_drive","externalId":"drive-customer-1"}'::jsonb,
    '{"label":"Driveway paving","externalSource":"telegram_google_drive","externalId":"drive-job-1"}'::jsonb,
    pg_temp.stage7_calculation('71111111-1111-4111-8111-111111111111'),
    pg_temp.stage7_document()
  )$$,
  'Trusted server atomically persists the first quote draft'
);
select is((select count(*)::integer from public.customers), 1, 'First draft creates one customer');
select is((select count(*)::integer from public.jobs), 1, 'First draft creates one job');
select is((select count(*)::integer from public.quotes), 1, 'First draft creates one quote container');
select is((select count(*)::integer from public.quote_versions), 1, 'First draft creates one immutable version');
select is((select count(*)::integer from public.quote_version_lines), 1, 'First draft snapshots one line');
select is((select count(*)::integer from public.pricing_calculation_snapshots), 1, 'First draft appends one pricing snapshot');
select is((select quote_number from public.quotes), 1::bigint, 'First business quote number starts at one');
select is(
  (select status || ':' || current_version_number from public.quotes),
  'draft:1',
  'Quote points to draft version one'
);
select is(
  (select count(*)::integer from public.business_audit_events where action = 'quote.version_created'),
  1,
  'Quote version creation is audited'
);

select lives_ok(
  $$select public.persist_quote_draft(
    '71111111-1111-4111-8111-111111111111',
    '{"displayName":"Alice Customer","externalSource":"telegram_google_drive","externalId":"drive-customer-1"}'::jsonb,
    '{"label":"Driveway paving","externalSource":"telegram_google_drive","externalId":"drive-job-1"}'::jsonb,
    pg_temp.stage7_calculation('71111111-1111-4111-8111-111111111111', 'b'),
    pg_temp.stage7_document()
  )$$,
  'Trusted server appends a second quote version'
);
select is((select count(*)::integer from public.customers), 1, 'External customer upsert does not duplicate the customer');
select is((select current_version_number from public.quotes), 2, 'Quote advances to version two');
select is((select count(*)::integer from public.pricing_calculation_snapshots), 2, 'Each version owns a new pricing snapshot');
select throws_ok(
  $$select public.persist_quote_draft(
    '71111111-1111-4111-8111-111111111111',
    '{"displayName":"Alice Customer","externalSource":"telegram_google_drive","externalId":"drive-customer-1"}'::jsonb,
    '{"label":"Driveway paving","externalSource":"telegram_google_drive","externalId":"drive-job-1"}'::jsonb,
    pg_temp.stage7_calculation('71111111-1111-4111-8111-111111111111', 'c', 45761),
    pg_temp.stage7_document()
  )$$,
  '22023',
  'Quote line totals do not reconcile with the calculation',
  'Mismatched line and quote totals are rejected'
);
select throws_ok(
  $$select public.persist_quote_draft(
    '72222222-2222-4222-8222-222222222222',
    '{"displayName":"Beta Customer","externalSource":"telegram_google_drive","externalId":"beta-customer"}'::jsonb,
    '{"label":"Beta job","externalSource":"telegram_google_drive","externalId":"beta-job"}'::jsonb,
    pg_temp.stage7_calculation('72222222-2222-4222-8222-222222222222', 'd'),
    pg_temp.stage7_document()
  )$$,
  '22023',
  'Quote line does not match its approved price-book version',
  'Cross-business price-book versions are rejected'
);
select throws_ok(
  $$update public.quote_versions set customer_message = 'changed'$$,
  '42501',
  null,
  'Trusted server has no quote-version update privilege'
);

reset role;
select throws_ok(
  $$update public.quote_versions set customer_message = 'changed'$$,
  '55000',
  'Quote versions, lines and acceptances are immutable',
  'Privileged quote-version updates are blocked by the mutation trigger'
);
select throws_ok(
  $$delete from public.quote_version_lines$$,
  '55000',
  'Quote versions, lines and acceptances are immutable',
  'Privileged quote-line deletes are blocked by the mutation trigger'
);

select set_config('request.jwt.claim.sub', '71111111-bbbb-4bbb-8bbb-111111111112', true);
set local role authenticated;
select is((select count(*)::integer from public.quotes), 1, 'Estimator reads their business quote');
select lives_ok(
  $$select public.accept_quote_version(
    '71111111-1111-4111-8111-111111111111',
    (select id from public.quotes),
    (select id from public.quote_versions where version_number = 2),
    'Alice Customer',
    'alice@example.com',
    'written'
  )$$,
  'Estimator can record acceptance of the current version'
);
select is((select status from public.quotes), 'accepted', 'Accepted quote status is recorded');
select is((select count(*)::integer from public.quote_acceptances), 1, 'Acceptance is append-only evidence');
select is((select status from public.jobs), 'accepted', 'Accepted quote advances the job status');
select is(
  (select count(*)::integer from public.business_audit_events where action = 'quote.accepted'),
  1,
  'Quote acceptance is audited'
);
select throws_ok(
  $$select public.accept_quote_version(
    '71111111-1111-4111-8111-111111111111',
    (select id from public.quotes),
    (select id from public.quote_versions where version_number = 2),
    'Alice Customer'
  )$$,
  '23505',
  null,
  'A quote cannot be accepted twice'
);
select throws_ok(
  $$update public.customers set display_name = 'Direct edit'$$,
  '42501',
  null,
  'Authenticated clients cannot directly mutate customer records'
);

set local role service_role;
select throws_ok(
  $$select public.persist_quote_draft(
    '71111111-1111-4111-8111-111111111111',
    '{"displayName":"Alice Customer","externalSource":"telegram_google_drive","externalId":"drive-customer-1"}'::jsonb,
    '{"label":"Driveway paving","externalSource":"telegram_google_drive","externalId":"drive-job-1"}'::jsonb,
    pg_temp.stage7_calculation('71111111-1111-4111-8111-111111111111', 'e'),
    pg_temp.stage7_document()
  )$$,
  '55000',
  'Accepted quotes cannot receive new versions',
  'Accepted quotes cannot be silently recalculated'
);

reset role;
select throws_ok(
  $$delete from public.quote_acceptances$$,
  '55000',
  'Quote versions, lines and acceptances are immutable',
  'Privileged acceptance deletes are blocked by the mutation trigger'
);

select set_config('request.jwt.claim.sub', '71111111-cccc-4ccc-8ccc-111111111113', true);
set local role authenticated;
select is((select count(*)::integer from public.quote_versions), 2, 'Viewer reads quote history for their business');
select throws_ok(
  $$select public.accept_quote_version(
    '71111111-1111-4111-8111-111111111111',
    (select id from public.quotes),
    (select id from public.quote_versions where version_number = 2),
    'Alice Customer'
  )$$,
  '42501',
  'Quote access is required',
  'Viewer cannot record quote acceptance'
);

select set_config('request.jwt.claim.sub', '72222222-aaaa-4aaa-8aaa-222222222222', true);
select is((select count(*)::integer from public.customers), 0, 'Another business cannot read Alpha customers');
select is((select count(*)::integer from public.quote_versions), 0, 'Another business cannot read Alpha quote versions');

set local role anon;
select throws_ok(
  $$select count(*) from public.quotes$$,
  '42501',
  null,
  'Anonymous quote access is denied'
);
select throws_ok(
  $$select public.accept_quote_version(
    '71111111-1111-4111-8111-111111111111',
    '70000000-0000-4000-8000-000000000001',
    '70000000-0000-4000-8000-000000000002',
    'Anonymous User'
  )$$,
  '42501',
  null,
  'Anonymous acceptance RPC access is denied'
);

select * from finish();
rollback;
