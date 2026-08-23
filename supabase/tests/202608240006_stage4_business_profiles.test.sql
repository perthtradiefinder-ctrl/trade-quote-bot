begin;

select plan(24);

insert into public.businesses (id, display_name)
values
  ('41111111-1111-4111-8111-111111111111', 'Stage 4 Alpha'),
  ('42222222-2222-4222-8222-222222222222', 'Stage 4 Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('41111111-1111-4111-8111-111111111111', 'd1111111-1111-4111-8111-111111111111', 'owner'),
  ('41111111-1111-4111-8111-111111111111', 'd2222222-2222-4222-8222-222222222222', 'estimator'),
  ('41111111-1111-4111-8111-111111111111', 'd3333333-3333-4333-8333-333333333333', 'viewer'),
  ('42222222-2222-4222-8222-222222222222', 'e1111111-1111-4111-8111-111111111111', 'owner');

select has_table('public', 'business_profiles', 'Business profiles table exists');
select has_pk('public', 'business_profiles', 'Business profiles have a primary key');
select is(
  (select relrowsecurity from pg_class where oid = 'public.business_profiles'::regclass),
  true,
  'Business profiles have RLS enabled'
);
select is(
  (select relforcerowsecurity from pg_class where oid = 'public.business_profiles'::regclass),
  true,
  'Business profiles have RLS forced'
);
select ok(
  has_table_privilege('authenticated', 'public.business_profiles', 'select'),
  'Authenticated users have profile read privilege'
);
select ok(
  not has_table_privilege('authenticated', 'public.business_profiles', 'insert'),
  'Authenticated users have no direct profile insert privilege'
);
select ok(
  not has_table_privilege('authenticated', 'public.business_profiles', 'update'),
  'Authenticated users have no direct profile update privilege'
);
select ok(
  not has_table_privilege('anon', 'public.business_profiles', 'select'),
  'Anonymous users have no profile read privilege'
);

select set_config('request.jwt.claim.sub', 'd1111111-1111-4111-8111-111111111111', true);
set local role authenticated;

select lives_ok(
  $$select public.upsert_business_profile(
    p_business_id => '41111111-1111-4111-8111-111111111111',
    p_legal_name => 'Alpha Paving Pty Ltd',
    p_abn => '53 004 085 616',
    p_contact_name => 'Alpha Owner',
    p_contact_email => 'OWNER@ALPHA.EXAMPLE',
    p_contact_phone => '0400 000 001',
    p_address_line_1 => '1 Paver Way',
    p_suburb => 'Perth',
    p_state => 'wa',
    p_postcode => '6000',
    p_gst_registered => true,
    p_gst_rate_basis_points => 1000,
    p_quote_number_prefix => 'AP'
  )$$,
  'Owner can create their business profile'
);
select is(
  (select abn from public.business_profiles where business_id = '41111111-1111-4111-8111-111111111111'),
  '53004085616',
  'ABN is normalized and validated'
);
select is(
  (select contact_email from public.business_profiles where business_id = '41111111-1111-4111-8111-111111111111'),
  'owner@alpha.example',
  'Contact email is normalized'
);
select is(
  (select count(*)::integer from public.business_profiles),
  1,
  'Owner reads their own profile'
);
select is(
  (select count(*)::integer from public.business_profiles where business_id = '42222222-2222-4222-8222-222222222222'),
  0,
  'Cross-business profiles remain hidden'
);
select is(
  (select count(*)::integer from public.business_audit_events where action = 'business_profile.created'),
  1,
  'Profile creation writes an audit event'
);
select throws_ok(
  $$update public.business_profiles set legal_name = 'Direct Edit'$$,
  '42501',
  null,
  'Direct profile updates are denied'
);
select throws_ok(
  $$select public.upsert_business_profile(
    p_business_id => '42222222-2222-4222-8222-222222222222',
    p_legal_name => 'Cross Tenant Edit'
  )$$,
  '42501',
  null,
  'Owner cannot write another business profile'
);

select set_config('request.jwt.claim.sub', 'd2222222-2222-4222-8222-222222222222', true);
select is(
  (select count(*)::integer from public.business_profiles),
  1,
  'Estimator can read their business profile'
);
select throws_ok(
  $$select public.upsert_business_profile(
    p_business_id => '41111111-1111-4111-8111-111111111111',
    p_legal_name => 'Estimator Edit'
  )$$,
  '42501',
  null,
  'Estimator cannot change the business profile'
);

select set_config('request.jwt.claim.sub', 'd1111111-1111-4111-8111-111111111111', true);
select throws_ok(
  $$select public.upsert_business_profile(
    p_business_id => '41111111-1111-4111-8111-111111111111',
    p_legal_name => 'Alpha Paving Pty Ltd',
    p_abn => '12345678901'
  )$$,
  '22023',
  null,
  'Invalid ABNs are rejected'
);
select throws_ok(
  $$select public.upsert_business_profile(
    p_business_id => '41111111-1111-4111-8111-111111111111',
    p_legal_name => 'Alpha Paving Pty Ltd',
    p_gst_rate_basis_points => 10001
  )$$,
  '22023',
  null,
  'Invalid GST rates are rejected'
);
select lives_ok(
  $$select public.upsert_business_profile(
    p_business_id => '41111111-1111-4111-8111-111111111111',
    p_legal_name => 'Alpha Paving and Landscaping Pty Ltd',
    p_abn => '53004085616',
    p_gst_registered => true,
    p_gst_rate_basis_points => 1000,
    p_default_quote_valid_days => 14,
    p_quote_number_prefix => 'APL'
  )$$,
  'Owner can update their business profile through the RPC'
);
select is(
  (select default_quote_valid_days from public.business_profiles where business_id = '41111111-1111-4111-8111-111111111111'),
  14,
  'Profile update is persisted'
);
select is(
  (select count(*)::integer from public.business_audit_events where entity_type = 'business_profile'),
  2,
  'Profile update writes a second audit event'
);

set local role anon;
select throws_ok(
  $$select public.upsert_business_profile(
    p_business_id => '41111111-1111-4111-8111-111111111111',
    p_legal_name => 'Anonymous Edit'
  )$$,
  '42501',
  null,
  'Anonymous profile RPC access is denied'
);

select * from finish();
rollback;
