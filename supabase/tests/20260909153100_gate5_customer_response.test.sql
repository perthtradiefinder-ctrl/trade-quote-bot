begin;

select plan(45);

insert into public.businesses (id, display_name)
values
  ('81111111-1111-4111-8111-111111111111', 'Gate 5 Alpha'),
  ('82222222-2222-4222-8222-222222222222', 'Gate 5 Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('81111111-1111-4111-8111-111111111111', '81111111-aaaa-4aaa-8aaa-111111111111', 'owner'),
  ('82222222-2222-4222-8222-222222222222', '82222222-aaaa-4aaa-8aaa-222222222222', 'owner');

insert into public.business_profiles (
  business_id, legal_name, contact_email, gst_registered, gst_rate_basis_points,
  default_quote_valid_days, quote_number_prefix
) values
  ('81111111-1111-4111-8111-111111111111', 'Gate 5 Alpha Pty Ltd', 'office@alpha.example', true, 1000, 30, 'Q'),
  ('82222222-2222-4222-8222-222222222222', 'Gate 5 Beta Pty Ltd', 'office@beta.example', true, 1000, 30, 'B');

insert into public.customers (id, business_id, display_name, email)
values (
  '81333333-3333-4333-8333-333333333333',
  '81111111-1111-4111-8111-111111111111',
  'Alice Customer',
  'alice@example.com'
);

insert into public.jobs (id, business_id, customer_id, label, status)
values
  (
    '81444444-4444-4444-8444-444444444441',
    '81111111-1111-4111-8111-111111111111',
    '81333333-3333-4333-8333-333333333333',
    'Acceptance driveway',
    'quoting'
  ),
  (
    '81444444-4444-4444-8444-444444444442',
    '81111111-1111-4111-8111-111111111111',
    '81333333-3333-4333-8333-333333333333',
    'Decline patio',
    'quoting'
  );

insert into public.price_book_items (
  id, business_id, item_code, item_name, item_type, unit_code,
  unit_cost_cents_ex_gst, unit_sell_cents_ex_gst,
  gst_applicable, default_waste_basis_points, current_version
) values (
  '81555555-5555-4555-8555-555555555555',
  '81111111-1111-4111-8111-111111111111',
  'PAV-G5',
  'Approved paving works',
  'material',
  'm2',
  5000,
  10000,
  true,
  0,
  1
);

insert into public.price_book_item_versions (
  business_id, item_id, version_number, item_code, item_name, item_type, unit_code,
  unit_cost_cents_ex_gst, unit_sell_cents_ex_gst, gst_applicable,
  default_waste_basis_points, is_active, changed_by_user_id
) values (
  '81111111-1111-4111-8111-111111111111',
  '81555555-5555-4555-8555-555555555555',
  1,
  'PAV-G5',
  'Approved paving works',
  'material',
  'm2',
  5000,
  10000,
  true,
  0,
  true,
  '81111111-aaaa-4aaa-8aaa-111111111111'
);

insert into public.pricing_calculation_snapshots (
  id, business_id, engine_version, input_hash, input_snapshot, output_snapshot,
  subtotal_cents_ex_gst, gst_cents, total_cents_inc_gst, deposit_cents_inc_gst,
  cost_status, total_cost_cents_ex_gst, gross_profit_cents_ex_gst,
  gross_margin_basis_points, created_by_user_id
) values
  (
    '81666666-6666-4666-8666-666666666661',
    '81111111-1111-4111-8111-111111111111',
    'pricing-v2', repeat('1', 64), '{}'::jsonb, '{}'::jsonb,
    10000, 1000, 11000, 0, 'complete', 5000, 5000, 5000,
    '81111111-aaaa-4aaa-8aaa-111111111111'
  ),
  (
    '81666666-6666-4666-8666-666666666662',
    '81111111-1111-4111-8111-111111111111',
    'pricing-v2', repeat('2', 64), '{}'::jsonb, '{}'::jsonb,
    20000, 2000, 22000, 0, 'complete', 10000, 10000, 5000,
    '81111111-aaaa-4aaa-8aaa-111111111111'
  );

insert into public.quotes (
  id, business_id, job_id, quote_number, status, current_version_number
) values
  (
    '81777777-7777-4777-8777-777777777771',
    '81111111-1111-4111-8111-111111111111',
    '81444444-4444-4444-8444-444444444441',
    51, 'draft', 1
  ),
  (
    '81777777-7777-4777-8777-777777777772',
    '81111111-1111-4111-8111-111111111111',
    '81444444-4444-4444-8444-444444444442',
    52, 'draft', 1
  );

insert into public.quote_versions (
  id, business_id, quote_id, version_number, pricing_calculation_snapshot_id,
  customer_message, assumptions, internal_notes, confirmation_items,
  payment_terms_snapshot, valid_until, created_by_user_id
) values
  (
    '81888888-8888-4888-8888-888888888881',
    '81111111-1111-4111-8111-111111111111',
    '81777777-7777-4777-8777-777777777771',
    1, '81666666-6666-4666-8666-666666666661',
    'Supply and install approved paving.', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    'Due within seven days', current_date + 30,
    '81111111-aaaa-4aaa-8aaa-111111111111'
  ),
  (
    '81888888-8888-4888-8888-888888888882',
    '81111111-1111-4111-8111-111111111111',
    '81777777-7777-4777-8777-777777777772',
    1, '81666666-6666-4666-8666-666666666662',
    'Supply and install approved paving.', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    'Due within seven days', current_date + 30,
    '81111111-aaaa-4aaa-8aaa-111111111111'
  );

insert into public.quote_version_lines (
  id, business_id, quote_version_id, line_number,
  price_book_item_id, price_book_version_number, item_code, item_name,
  item_type, unit_code, quantity, pricing_mode, unit_cost_cents_ex_gst,
  unit_sell_cents_ex_gst, waste_basis_points, markup_basis_points,
  line_cost_cents_ex_gst, line_sell_cents_ex_gst, gst_cents,
  line_total_cents_inc_gst, gst_applicable
) values
  (
    '81999999-9999-4999-8999-999999999991',
    '81111111-1111-4111-8111-111111111111',
    '81888888-8888-4888-8888-888888888881',
    1, '81555555-5555-4555-8555-555555555555', 1,
    'PAV-G5', 'Approved paving works', 'material', 'm2', 1,
    'fixed_sell', 5000, 10000, 0, null, 5000, 10000, 1000, 11000, true
  ),
  (
    '81999999-9999-4999-8999-999999999992',
    '81111111-1111-4111-8111-111111111111',
    '81888888-8888-4888-8888-888888888882',
    1, '81555555-5555-4555-8555-555555555555', 1,
    'PAV-G5', 'Approved paving works', 'material', 'm2', 2,
    'fixed_sell', 5000, 10000, 0, null, 10000, 20000, 2000, 22000, true
  );

insert into public.quote_documents (
  id, business_id, quote_version_id, object_path, sha256_checksum,
  byte_size, generated_by_user_id
) values
  (
    '81aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    '81111111-1111-4111-8111-111111111111',
    '81888888-8888-4888-8888-888888888881',
    '81111111-1111-4111-8111-111111111111/81888888-8888-4888-8888-888888888881/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf',
    repeat('a', 64), 1200, '81111111-aaaa-4aaa-8aaa-111111111111'
  ),
  (
    '81aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    '81111111-1111-4111-8111-111111111111',
    '81888888-8888-4888-8888-888888888882',
    '81111111-1111-4111-8111-111111111111/81888888-8888-4888-8888-888888888882/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.pdf',
    repeat('b', 64), 1200, '81111111-aaaa-4aaa-8aaa-111111111111'
  );

select has_table('public', 'quote_customer_response_tokens', 'Customer response tokens table exists');
select has_table('public', 'quote_customer_responses', 'Customer responses table exists');
select has_index(
  'public', 'quote_customer_responses', 'quote_customer_responses_business_token_idx',
  'Response token foreign key has a covering index'
);
select has_index(
  'public', 'quote_customer_responses', 'quote_customer_responses_business_acceptance_idx',
  'Response acceptance foreign key has a covering index'
);
select is(
  (select count(*)::integer from pg_class where oid in (
    'public.quote_customer_response_tokens'::regclass,
    'public.quote_customer_responses'::regclass
  ) and relrowsecurity and relforcerowsecurity),
  2,
  'Gate 5 tables enforce RLS'
);
select ok(
  not has_table_privilege('anon', 'public.quote_customer_response_tokens', 'SELECT,INSERT,UPDATE,DELETE'),
  'Anonymous clients have no response-token table access'
);
select ok(
  not has_table_privilege('authenticated', 'public.quote_customer_response_tokens', 'SELECT'),
  'Authenticated clients cannot read token hashes'
);
select ok(
  has_table_privilege('authenticated', 'public.quote_customer_responses', 'SELECT'),
  'Authenticated members can read response evidence through RLS'
);
select ok(
  not has_function_privilege('anon', 'public.service_get_customer_quote_response_by_token(text,text,text)', 'EXECUTE'),
  'Anonymous clients cannot execute the token resolver directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.service_respond_to_customer_quote_by_token(text,uuid,text,text,text,text,text,text)', 'EXECUTE'),
  'Authenticated browsers cannot execute the public response writer directly'
);
select ok(
  has_function_privilege('service_role', 'public.service_respond_to_customer_quote_by_token(text,uuid,text,text,text,text,text,text)', 'EXECUTE'),
  'Trusted server can execute the response writer'
);
select ok(
  has_function_privilege('authenticated', 'public.api_prepare_customer_response_link(uuid,uuid,uuid,uuid,text,timestamptz,text,text)', 'EXECUTE'),
  'Authenticated estimators can prepare response links'
);

select set_config('request.jwt.claim.sub', '81111111-aaaa-4aaa-8aaa-111111111111', true);
set local role authenticated;

select lives_ok(
  $$select public.api_prepare_customer_response_link(
    '81111111-1111-4111-8111-111111111111',
    '81888888-8888-4888-8888-888888888881',
    '81bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    '81cccccc-cccc-4ccc-8ccc-ccccccccccc1',
    repeat('a', 64),
    now() + interval '14 days',
    'Alice Customer',
    'alice@example.com'
  )$$,
  'Estimator prepares an acceptance link for the exact immutable version'
);
select lives_ok(
  $$select public.api_prepare_customer_response_link(
    '81111111-1111-4111-8111-111111111111',
    '81888888-8888-4888-8888-888888888882',
    '81bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    '81cccccc-cccc-4ccc-8ccc-ccccccccccc2',
    repeat('b', 64),
    now() + interval '14 days',
    'Alice Customer',
    'alice@example.com'
  )$$,
  'Estimator prepares a separate decline test link'
);

reset role;
select is(
  (select quote_version_id from public.quote_customer_response_tokens where token_hash = repeat('a', 64)),
  '81888888-8888-4888-8888-888888888881'::uuid,
  'Response token is bound to the exact quote version'
);
select is(
  (select status from public.quotes where id = '81777777-7777-4777-8777-777777777771'),
  'sent',
  'Preparing the customer link marks the quote sent'
);
select is(
  (select status from public.jobs where id = '81444444-4444-4444-8444-444444444441'),
  'quoted',
  'Preparing the customer link advances the job to quoted'
);

set local role authenticated;
select throws_ok(
  $$select public.api_prepare_customer_response_link(
    '82222222-2222-4222-8222-222222222222',
    '81888888-8888-4888-8888-888888888881',
    extensions.gen_random_uuid(), extensions.gen_random_uuid(), repeat('d', 64),
    now() + interval '14 days', 'Alice Customer', 'alice@example.com'
  )$$,
  '42501',
  'Customer response link access is required',
  'Cross-business response-link preparation is denied'
);

reset role;
insert into public.quote_customer_response_tokens (
  id, business_id, quote_id, quote_version_id, creation_idempotency_key,
  token_hash, recipient_name, recipient_email, expires_at,
  created_by_user_id, created_at
) values (
  '81cccccc-cccc-4ccc-8ccc-ccccccccccc3',
  '81111111-1111-4111-8111-111111111111',
  '81777777-7777-4777-8777-777777777772',
  '81888888-8888-4888-8888-888888888882',
  '81bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  repeat('c', 64), 'Alice Customer', 'alice@example.com',
  now() - interval '1 day',
  '81111111-aaaa-4aaa-8aaa-111111111111',
  now() - interval '2 days'
);

set local role service_role;

select lives_ok(
  $$select public.service_get_customer_quote_response_by_token(
    repeat('a', 64), repeat('1', 64), 'Gate 5 test agent'
  )$$,
  'Trusted server resolves the secure customer quote'
);

reset role;
select ok(
  not (
    public.service_get_customer_quote_response_by_token(repeat('a', 64), repeat('1', 64), 'Gate 5 test agent')
    -> 'bundle' -> 'business' ? 'id'
  ),
  'Public bundle excludes internal business identifiers'
);
select ok(
  not (
    (public.service_get_customer_quote_response_by_token(repeat('a', 64), repeat('1', 64), 'Gate 5 test agent')
      -> 'bundle' -> 'lines' -> 0)
    ?| array['itemCode','priceBookVersionNumber','unitCostCentsExGst','lineCostCentsExGst','grossProfitCentsExGst']
  ),
  'Public bundle excludes SKU, price-book and internal cost fields'
);
select is(
  (
    public.service_get_customer_quote_response_by_token(repeat('a', 64), repeat('1', 64), 'Gate 5 test agent')
    #>> '{bundle,calculation,totalCentsIncGst}'
  )::bigint,
  11000::bigint,
  'Public quote uses the saved deterministic customer total'
);
select is(
  (select count(*)::integer from public.business_audit_events where action = 'quote.response_link_viewed'),
  1,
  'First customer view is audited once'
);
select throws_ok(
  $$select public.service_get_customer_quote_response_by_token(
    repeat('f', 64), repeat('1', 64), 'Gate 5 test agent'
  )$$,
  '42501',
  'Customer quote link is unavailable',
  'Invalid token hashes are rejected without tenant disclosure'
);
select throws_ok(
  $$select public.service_get_customer_quote_response_by_token(
    repeat('c', 64), repeat('1', 64), 'Gate 5 test agent'
  )$$,
  '42501',
  'Customer quote link is unavailable',
  'Expired response tokens are rejected'
);

select lives_ok(
  $$select public.service_respond_to_customer_quote_by_token(
    repeat('a', 64),
    '81dddddd-dddd-4ddd-8ddd-ddddddddddd1',
    'question', 'Alice Customer', 'alice@example.com',
    'Can the start date be moved?', repeat('1', 64), 'Gate 5 test agent'
  )$$,
  'Customer can submit a question against the exact version'
);
select is(
  (select quote_version_id from public.quote_customer_responses where response_type = 'question'),
  '81888888-8888-4888-8888-888888888881'::uuid,
  'Question evidence records the exact quote version'
);
select lives_ok(
  $$select public.service_respond_to_customer_quote_by_token(
    repeat('a', 64),
    '81dddddd-dddd-4ddd-8ddd-ddddddddddd1',
    'question', 'Alice Customer', 'alice@example.com',
    'Can the start date be moved?', repeat('1', 64), 'Gate 5 test agent'
  )$$,
  'Duplicate question submission is idempotent'
);
select is(
  (select count(*)::integer from public.quote_customer_responses where response_type = 'question'),
  1,
  'Duplicate question does not create another response'
);
select throws_ok(
  $$select public.service_respond_to_customer_quote_by_token(
    repeat('a', 64),
    '81dddddd-dddd-4ddd-8ddd-ddddddddddd1',
    'question', 'Alice Customer', 'alice@example.com',
    'A different question', repeat('1', 64), 'Gate 5 test agent'
  )$$,
  '22023',
  'Idempotency key does not match this response',
  'Reused idempotency key with a different payload is rejected'
);
select is(
  (select total_cents_inc_gst from public.pricing_calculation_snapshots where id = '81666666-6666-4666-8666-666666666661'),
  11000::bigint,
  'Question submission cannot alter deterministic quote totals'
);

select lives_ok(
  $$select public.service_respond_to_customer_quote_by_token(
    repeat('a', 64),
    '81eeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
    'accept', 'Alice Customer', 'alice@example.com',
    null, repeat('1', 64), 'Gate 5 test agent'
  )$$,
  'Customer accepts the exact immutable quote version'
);
select is(
  (select quote_version_id from public.quote_acceptances),
  '81888888-8888-4888-8888-888888888881'::uuid,
  'Acceptance binds permanently to the viewed quote version'
);
select is(
  (select status from public.quotes where id = '81777777-7777-4777-8777-777777777771'),
  'accepted',
  'Accepted quote status is recorded'
);
select ok(
  (select consumed_at is not null from public.quote_customer_response_tokens where token_hash = repeat('a', 64)),
  'Acceptance consumes the response token'
);
select lives_ok(
  $$select public.service_respond_to_customer_quote_by_token(
    repeat('a', 64),
    '81eeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
    'accept', 'Alice Customer', 'alice@example.com',
    null, repeat('1', 64), 'Gate 5 test agent'
  )$$,
  'Duplicate Accept tap returns the existing terminal response'
);
select is(
  (select count(*)::integer from public.quote_acceptances),
  1,
  'Duplicate Accept tap does not create a second acceptance'
);

select lives_ok(
  $$select public.service_respond_to_customer_quote_by_token(
    repeat('b', 64),
    '81eeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
    'decline', 'Alice Customer', 'alice@example.com',
    null, repeat('1', 64), 'Gate 5 test agent'
  )$$,
  'Customer can decline another exact quote version'
);
select is(
  (select status from public.quotes where id = '81777777-7777-4777-8777-777777777772'),
  'declined',
  'Decline records quote status without changing financial values'
);
select is(
  (select total_cents_inc_gst from public.pricing_calculation_snapshots where id = '81666666-6666-4666-8666-666666666662'),
  22000::bigint,
  'Decline leaves the immutable deterministic total unchanged'
);
select is(
  (select count(*)::integer from public.business_audit_events where action in (
    'quote.response.accept', 'quote.response.decline', 'quote.response.question'
  )),
  3,
  'Accept, Decline and Question each have audit evidence'
);
select throws_ok(
  $$update public.quote_customer_responses set responder_name = 'Changed Customer'$$,
  '55000',
  'Customer quote responses are immutable',
  'Customer response evidence cannot be changed'
);
select throws_ok(
  $$update public.quote_versions set customer_message = 'Silently changed' where id = '81888888-8888-4888-8888-888888888881'$$,
  '55000',
  'Quote versions, lines and acceptances are immutable',
  'Accepted quote content remains immutable'
);

reset role;
select set_config('request.jwt.claim.sub', '81111111-aaaa-4aaa-8aaa-111111111111', true);
set local role authenticated;
select is(
  jsonb_array_length(public.api_list_quote_customer_responses(
    '81111111-1111-4111-8111-111111111111',
    '81777777-7777-4777-8777-777777777771'
  )),
  2,
  'Estimator sees exact-version acceptance and question evidence'
);

select set_config('request.jwt.claim.sub', '82222222-aaaa-4aaa-8aaa-222222222222', true);
select is(
  (select count(*)::integer from public.quote_customer_responses),
  0,
  'RLS prevents another business from reading customer responses'
);

select * from finish();
rollback;
