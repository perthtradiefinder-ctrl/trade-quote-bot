begin;

select plan(10);

-- These UUIDs are test identities. The test transaction rolls back all seed data.
insert into public.businesses (id, display_name)
values
  ('11111111-1111-4111-8111-111111111111', 'Alpha Paving'),
  ('22222222-2222-4222-8222-222222222222', 'Beta Landscaping');

insert into public.business_members (business_id, user_id, member_role)
values
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner'),
  ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'owner');

insert into public.business_audit_events (business_id, action, entity_type)
values
  ('11111111-1111-4111-8111-111111111111', 'business.created', 'business'),
  ('22222222-2222-4222-8222-222222222222', 'business.created', 'business');

select has_table('public', 'businesses', 'Businesses table exists');
select has_table('public', 'business_members', 'Membership table exists');
select has_table('public', 'business_audit_events', 'Audit table exists');
select has_index('public', 'business_members', 'business_members_user_business_idx', 'RLS lookup index exists');

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
set local role authenticated;

select is(
  (select count(*) from public.businesses)::integer,
  1,
  'A member can read only their own business'
);

select is(
  (select count(*) from public.business_audit_events)::integer,
  1,
  'A member can read only their own audit events'
);

select lives_ok(
  $$update public.businesses
    set display_name = 'Alpha Paving Updated'
    where id = '11111111-1111-4111-8111-111111111111'$$,
  'A manager can update their own business display name'
);

select throws_ok(
  $$update public.businesses
    set status = 'suspended'
    where id = '11111111-1111-4111-8111-111111111111'$$,
  '42501',
  null,
  'Business status cannot be client-edited'
);

select throws_ok(
  $$insert into public.businesses (display_name) values ('Unauthorised Tenant')$$,
  '42501',
  null,
  'Direct business inserts are denied; the RPC is required'
);

select throws_ok(
  $$insert into public.business_members (business_id, user_id, member_role)
    values ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner')$$,
  '42501',
  null,
  'Direct cross-business membership changes are denied'
);

select * from finish();
rollback;
