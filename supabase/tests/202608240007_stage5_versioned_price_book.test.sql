begin;

select plan(33);

insert into public.businesses (id, display_name)
values
  ('51111111-1111-4111-8111-111111111111', 'Stage 5 Alpha'),
  ('52222222-2222-4222-8222-222222222222', 'Stage 5 Beta');

insert into public.business_members (business_id, user_id, member_role)
values
  ('51111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111111', 'owner'),
  ('51111111-1111-4111-8111-111111111111', 'f2222222-2222-4222-8222-222222222222', 'estimator'),
  ('51111111-1111-4111-8111-111111111111', 'f3333333-3333-4333-8333-333333333333', 'viewer'),
  ('52222222-2222-4222-8222-222222222222', 'f4444444-4444-4444-8444-444444444444', 'owner');

insert into public.price_book_categories (id, business_id, name)
values ('5bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '52222222-2222-4222-8222-222222222222', 'Beta Materials');

select has_table('public', 'price_book_categories', 'Price-book categories table exists');
select has_table('public', 'price_book_items', 'Price-book items table exists');
select has_table('public', 'price_book_item_versions', 'Price-book item versions table exists');
select has_index(
  'public',
  'price_book_categories',
  'price_book_categories_business_sort_idx',
  'Categories have a business-led sort index'
);
select has_index(
  'public',
  'price_book_items',
  'price_book_items_business_active_type_idx',
  'Items have a business-led active/type index'
);
select has_index(
  'public',
  'price_book_items',
  'price_book_items_business_code_uidx',
  'Item codes are unique within a business'
);
select is(
  (
    select count(*)::integer
    from pg_class
    where oid in (
      'public.price_book_categories'::regclass,
      'public.price_book_items'::regclass,
      'public.price_book_item_versions'::regclass
    )
      and relrowsecurity
  ),
  3,
  'All price-book tables have RLS enabled'
);
select is(
  (
    select count(*)::integer
    from pg_class
    where oid in (
      'public.price_book_categories'::regclass,
      'public.price_book_items'::regclass,
      'public.price_book_item_versions'::regclass
    )
      and relforcerowsecurity
  ),
  3,
  'All price-book tables have RLS forced'
);
select ok(
  has_table_privilege('authenticated', 'public.price_book_items', 'select'),
  'Authenticated users have price-book read privilege'
);
select ok(
  not has_table_privilege('authenticated', 'public.price_book_items', 'insert'),
  'Authenticated users have no direct item insert privilege'
);
select ok(
  not has_table_privilege('authenticated', 'public.price_book_item_versions', 'update'),
  'Version history cannot be directly updated'
);

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111111', true);
set local role authenticated;

select lives_ok(
  $$select public.upsert_price_book_category(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_name => 'Pavers',
    p_description => 'Paving materials',
    p_sort_order => 10
  )$$,
  'Owner can create a price-book category'
);
select lives_ok(
  $$select public.upsert_price_book_item(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_item_code => 'PAV-001',
    p_item_name => 'Standard Concrete Paver',
    p_item_type => 'material',
    p_unit_code => 'm2',
    p_unit_cost_cents_ex_gst => 3200,
    p_unit_sell_cents_ex_gst => 4500,
    p_category_id => (
      select id from public.price_book_categories where name = 'Pavers'
    ),
    p_default_waste_basis_points => 1000,
    p_supplier_name => 'Example Paver Supply',
    p_supplier_sku => 'STD-PAVER'
  )$$,
  'Owner can create a price-book item'
);
select is(
  (select count(*)::integer from public.price_book_categories where business_id = '51111111-1111-4111-8111-111111111111'),
  1,
  'Owner reads their own category'
);
select is(
  (select current_version from public.price_book_items where item_code = 'PAV-001'),
  1,
  'New item starts at version one'
);
select is(
  (select count(*)::integer from public.price_book_item_versions where item_code = 'PAV-001'),
  1,
  'New item writes one immutable version'
);
select is(
  (select unit_cost_cents_ex_gst from public.price_book_item_versions where item_code = 'PAV-001' and version_number = 1),
  3200::bigint,
  'Version one stores the approved cost in cents'
);
select is(
  (select count(*)::integer from public.business_audit_events where entity_type in ('price_book_category', 'price_book_item')),
  2,
  'Category and item creation are audited'
);
select lives_ok(
  $$select public.upsert_price_book_item(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_item_code => 'PAV-001',
    p_item_name => 'Standard Concrete Paver',
    p_item_type => 'material',
    p_unit_code => 'm2',
    p_unit_cost_cents_ex_gst => 3500,
    p_unit_sell_cents_ex_gst => 4800,
    p_item_id => (
      select id from public.price_book_items where item_code = 'PAV-001'
    ),
    p_category_id => (
      select id from public.price_book_categories where name = 'Pavers'
    ),
    p_default_waste_basis_points => 1200,
    p_supplier_name => 'Example Paver Supply',
    p_supplier_sku => 'STD-PAVER'
  )$$,
  'Owner can update a price-book item through the RPC'
);
select is(
  (select current_version from public.price_book_items where item_code = 'PAV-001'),
  2,
  'Current item advances to version two'
);
select is(
  (select unit_cost_cents_ex_gst from public.price_book_items where item_code = 'PAV-001'),
  3500::bigint,
  'Current item stores the updated cost'
);
select is(
  (select count(*)::integer from public.price_book_item_versions where item_code = 'PAV-001'),
  2,
  'Item update appends a second immutable version'
);
select is(
  (select unit_cost_cents_ex_gst from public.price_book_item_versions where item_code = 'PAV-001' and version_number = 1),
  3200::bigint,
  'Historical version remains unchanged'
);
select throws_ok(
  $$update public.price_book_items set unit_cost_cents_ex_gst = 1 where item_code = 'PAV-001'$$,
  '42501',
  null,
  'Direct price-book updates are denied'
);
select throws_ok(
  $$select public.upsert_price_book_item(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_item_code => 'CROSS-001',
    p_item_name => 'Cross Tenant Category Item',
    p_item_type => 'material',
    p_unit_code => 'each',
    p_unit_cost_cents_ex_gst => 100,
    p_category_id => '5bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  )$$,
  '22023',
  null,
  'Cross-business category assignment is denied'
);
select throws_ok(
  $$select public.upsert_price_book_item(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_item_code => 'BAD-COST',
    p_item_name => 'Negative Cost',
    p_item_type => 'material',
    p_unit_code => 'each',
    p_unit_cost_cents_ex_gst => -1
  )$$,
  '22023',
  null,
  'Negative rates are rejected'
);
select throws_ok(
  $$select public.upsert_price_book_item(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_item_code => 'BAD-UNIT',
    p_item_name => 'Invalid Unit',
    p_item_type => 'material',
    p_unit_code => 'bucket',
    p_unit_cost_cents_ex_gst => 100
  )$$,
  '22023',
  null,
  'Unknown units are rejected'
);

select set_config('request.jwt.claim.sub', 'f4444444-4444-4444-8444-444444444444', true);
select is(
  (select count(*)::integer from public.price_book_items),
  0,
  'Another business cannot read Alpha price-book items'
);

select set_config('request.jwt.claim.sub', 'f2222222-2222-4222-8222-222222222222', true);
select is(
  (select count(*)::integer from public.price_book_items),
  1,
  'Estimator can read their business price book'
);
select throws_ok(
  $$select public.upsert_price_book_item(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_item_code => 'PAV-001',
    p_item_name => 'Estimator Edit',
    p_item_type => 'material',
    p_unit_code => 'm2',
    p_unit_cost_cents_ex_gst => 1,
    p_item_id => (
      select id from public.price_book_items where item_code = 'PAV-001'
    )
  )$$,
  '42501',
  null,
  'Estimator cannot change approved price-book rates'
);

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-333333333333', true);
select is(
  (select count(*)::integer from public.price_book_item_versions),
  2,
  'Viewer can read price-book history for their business'
);

set local role anon;
select throws_ok(
  $$select count(*) from public.price_book_items$$,
  '42501',
  null,
  'Anonymous price-book table access is denied'
);
select throws_ok(
  $$select public.upsert_price_book_category(
    p_business_id => '51111111-1111-4111-8111-111111111111',
    p_name => 'Anonymous Category'
  )$$,
  '42501',
  null,
  'Anonymous price-book RPC access is denied'
);

select * from finish();
rollback;
