begin;

select plan(10);

select has_table('public', 'product_visual_specs', 'product_visual_specs exists');
select ok((select relrowsecurity and relforcerowsecurity from pg_catalog.pg_class where oid = 'public.product_visual_specs'::regclass), 'product_visual_specs has forced RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'SELECT'), 'authenticated members can select visual specs through RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'INSERT'), 'business managers can insert visual specs through RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'UPDATE'), 'business managers can update visual specs through RLS');
select ok(not pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'DELETE'), 'authenticated users cannot delete visual specs directly');
select ok(exists (
  select 1 from pg_catalog.pg_constraint
  where conrelid = 'public.product_visual_specs'::regclass and contype = 'f'
    and pg_catalog.pg_get_constraintdef(oid) ilike '%price_book_items%'
), 'visual spec is linked to a Price Book item');
select ok(exists (
  select 1 from pg_catalog.pg_constraint
  where conrelid = 'public.product_visual_specs'::regclass and contype = 'c'
    and pg_catalog.pg_get_constraintdef(oid) ilike '%module_width_mm%'
), 'visual module width is constrained');
select ok(exists (
  select 1 from pg_catalog.pg_constraint
  where conrelid = 'public.product_visual_specs'::regclass and contype = 'c'
    and pg_catalog.pg_get_constraintdef(oid) ilike '%module_height_mm%'
), 'visual module height is constrained');
select ok(not exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'product_visual_specs'
    and column_name in (
      'unit_cost_cents_ex_gst','unit_sell_cents_ex_gst','cost_cents_ex_gst','sell_cents_ex_gst',
      'markup_basis_points','margin_basis_points','gst_cents','total_cents','gross_profit_cents_ex_gst'
    )
), 'visual specs contain no commercial financial columns');

select * from finish();
rollback;
