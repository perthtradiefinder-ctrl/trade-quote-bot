begin;

select plan(10);

select has_table('public', 'product_visual_specs', 'product_visual_specs exists');
select ok((select relrowsecurity and relforcerowsecurity from pg_catalog.pg_class where oid = 'public.product_visual_specs'::regclass), 'product_visual_specs has forced RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'SELECT'), 'authenticated members can select visual specs through RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'INSERT'), 'business managers can insert visual specs through RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'UPDATE'), 'business managers can update visual specs through RLS');
select ok(not pg_catalog.has_table_privilege('authenticated', 'public.product_visual_specs', 'DELETE'), 'authenticated users cannot delete visual specs directly');
select col_is_fk('public', 'product_visual_specs', 'price_book_item_id', 'visual spec is linked to a Price Book item');
select col_has_check('public', 'product_visual_specs', 'module_width_mm', 'visual module width is constrained');
select col_has_check('public', 'product_visual_specs', 'module_height_mm', 'visual module height is constrained');
select ok(not exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'product_visual_specs'
    and column_name ~* '(cost|sell|price|markup|margin|gst|total)'
), 'visual specs contain no commercial financial columns');

select * from finish();
rollback;
