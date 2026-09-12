begin;

select plan(25);

select has_table('public', 'job_makeovers', 'job_makeovers exists');
select has_table('public', 'quote_version_presentations', 'quote_version_presentations exists');
select has_table('public', 'quote_version_visuals', 'quote_version_visuals exists');

select ok((select relrowsecurity and relforcerowsecurity from pg_catalog.pg_class where oid = 'public.job_makeovers'::regclass), 'job_makeovers has forced RLS');
select ok((select relrowsecurity and relforcerowsecurity from pg_catalog.pg_class where oid = 'public.quote_version_presentations'::regclass), 'quote_version_presentations has forced RLS');
select ok((select relrowsecurity and relforcerowsecurity from pg_catalog.pg_class where oid = 'public.quote_version_visuals'::regclass), 'quote_version_visuals has forced RLS');

select ok(not pg_catalog.has_table_privilege('authenticated', 'public.job_makeovers', 'INSERT'), 'authenticated cannot directly insert approved makeovers');
select ok(not pg_catalog.has_table_privilege('authenticated', 'public.quote_version_presentations', 'INSERT'), 'authenticated cannot directly insert presentation snapshots');
select ok(not pg_catalog.has_table_privilege('authenticated', 'public.quote_version_visuals', 'INSERT'), 'authenticated cannot directly insert quote visuals');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.job_makeovers', 'SELECT'), 'authenticated members may read makeovers through RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.quote_version_presentations', 'SELECT'), 'authenticated members may read presentation snapshots through RLS');
select ok(pg_catalog.has_table_privilege('authenticated', 'public.quote_version_visuals', 'SELECT'), 'authenticated members may read quote visuals through RLS');

select has_trigger('public', 'job_makeovers', 'job_makeovers_immutable', 'approved makeovers are immutable');
select has_trigger('public', 'quote_version_presentations', 'quote_version_presentations_immutable', 'quote presentation snapshots are immutable');
select has_trigger('public', 'quote_version_visuals', 'quote_version_visuals_immutable', 'quote visual snapshots are immutable');

select has_function('public', 'api_approve_job_makeover', array['uuid','uuid','uuid','uuid','jsonb'], 'makeover approval RPC exists');
select has_function('public', 'api_create_quote_version_v3', array['uuid','uuid','uuid','uuid','jsonb','jsonb'], 'quote version v3 RPC exists');
select has_function('public', 'service_get_customer_quote_visual_asset_by_token', array['text','text'], 'service-only visual asset lookup exists');
select has_function('public', 'service_get_customer_quote_brand_asset_by_token', array['text'], 'service-only brand asset lookup exists');

select ok(pg_catalog.has_function_privilege('authenticated', 'public.api_approve_job_makeover(uuid,uuid,uuid,uuid,jsonb)', 'EXECUTE'), 'authenticated estimator path can approve a makeover through RPC');
select ok(not pg_catalog.has_function_privilege('authenticated', 'public.service_get_customer_quote_visual_asset_by_token(text,text)', 'EXECUTE'), 'customer visual storage lookup is not browser executable');
select ok(pg_catalog.has_function_privilege('service_role', 'public.service_get_customer_quote_visual_asset_by_token(text,text)', 'EXECUTE'), 'service role can resolve visual storage after token validation');
select ok(not pg_catalog.has_function_privilege('authenticated', 'public.service_get_customer_quote_brand_asset_by_token(text)', 'EXECUTE'), 'customer logo storage lookup is not browser executable');
select ok(pg_catalog.has_function_privilege('service_role', 'public.service_get_customer_quote_brand_asset_by_token(text)', 'EXECUTE'), 'service role can resolve snapshotted logo after token validation');

select ok(
  pg_catalog.pg_get_functiondef('private.build_public_customer_quote_bundle(uuid,uuid)'::regprocedure) !~* 'objectPath|bucketId|unitCostCentsExGst|grossProfit|markupBasisPoints',
  'public customer bundle wrapper does not expose private paths or internal financial fields'
);

select * from finish();
rollback;
