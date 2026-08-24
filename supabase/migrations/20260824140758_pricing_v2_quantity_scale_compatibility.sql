do $migration$
declare
  ddl text;
begin
  select pg_catalog.pg_get_functiondef(
    'public.api_create_quote_version(uuid,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure
  ) into ddl;

  if pg_catalog.strpos(ddl, $anchor$  quantity_text text;$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$  calculation_input := p_calculation -> 'inputSnapshot';$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$  if p_calculation ->> 'calculationVersion' <> 'pricing-v1'$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$      or quantity_text !~ '^(0|[1-9][0-9]*)([.][0-9]{0,5}[1-9])?$'$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$      quantity_microunits := (quantity_text::numeric * 1000000)::bigint;$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$    if quantity_microunits <= 0 or quantity_microunits > 1000000000000000$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$      cost_quantity_microunits::numeric * expected_version.unit_cost_cents_ex_gst, 1000000$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$        quantity_microunits::numeric * expected_version.unit_sell_cents_ex_gst, 1000000$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$    'calculationVersion', 'pricing-v1',$anchor$) = 0
    or pg_catalog.strpos(ddl, $anchor$    target_snapshot_id, p_business_id, 'pricing-v1', pricing_input_hash,$anchor$) = 0 then
    raise exception 'pricing-v2 migration aborted: deployed pricing-v1 RPC no longer matches the reviewed Stage 20 definition';
  end if;

  ddl := pg_catalog.replace(
    ddl,
    $old$  quantity_text text;$old$,
    $new$  quantity_text text;
  calculation_version text := p_calculation ->> 'calculationVersion';
  quantity_scale bigint;
  quantity_pattern text;$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$  calculation_input := p_calculation -> 'inputSnapshot';$old$,
    $new$  if calculation_version = 'pricing-v1' then
    quantity_scale := 1000000;
    quantity_pattern := '^(0|[1-9][0-9]*)([.][0-9]{0,5}[1-9])?$';
  elsif calculation_version = 'pricing-v2' then
    quantity_scale := 100000;
    quantity_pattern := '^(0|[1-9][0-9]*)([.][0-9]{0,4}[1-9])?$';
  else
    raise exception using errcode = '22023', message = 'Unsupported pricing calculation version';
  end if;

  calculation_input := p_calculation -> 'inputSnapshot';$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$  if p_calculation ->> 'calculationVersion' <> 'pricing-v1'
    or pg_catalog.jsonb_typeof(calculation_input) <> 'object'$old$,
    $new$  if pg_catalog.jsonb_typeof(calculation_input) <> 'object'$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$      or quantity_text !~ '^(0|[1-9][0-9]*)([.][0-9]{0,5}[1-9])?$'$old$,
    $new$      or quantity_text !~ quantity_pattern$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$      quantity_microunits := (quantity_text::numeric * 1000000)::bigint;$old$,
    $new$      quantity_microunits := (quantity_text::numeric * quantity_scale)::bigint;$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$    if quantity_microunits <= 0 or quantity_microunits > 1000000000000000$old$,
    $new$    if quantity_microunits <= 0 or quantity_microunits > 1000000000 * quantity_scale$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$      cost_quantity_microunits::numeric * expected_version.unit_cost_cents_ex_gst, 1000000$old$,
    $new$      cost_quantity_microunits::numeric * expected_version.unit_cost_cents_ex_gst, quantity_scale$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$        quantity_microunits::numeric * expected_version.unit_sell_cents_ex_gst, 1000000$old$,
    $new$        quantity_microunits::numeric * expected_version.unit_sell_cents_ex_gst, quantity_scale$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$    'calculationVersion', 'pricing-v1',$old$,
    $new$    'calculationVersion', calculation_version,$new$
  );

  ddl := pg_catalog.replace(
    ddl,
    $old$    target_snapshot_id, p_business_id, 'pricing-v1', pricing_input_hash,$old$,
    $new$    target_snapshot_id, p_business_id, calculation_version, pricing_input_hash,$new$
  );

  if pg_catalog.strpos(ddl, $check$calculation_version = 'pricing-v2'$check$) = 0
    or pg_catalog.strpos(ddl, $check$quantity_scale := 100000;$check$) = 0
    or pg_catalog.strpos(ddl, $check$'calculationVersion', calculation_version$check$) = 0 then
    raise exception 'pricing-v2 migration aborted: transformed RPC did not contain required pricing-v2 contract';
  end if;

  execute ddl;
end;
$migration$;

comment on function public.api_create_quote_version(uuid, uuid, uuid, uuid, jsonb, jsonb)
is 'Deterministically validates and persists quote versions. pricing-v1 retains 1,000,000 quantity scale; pricing-v2 uses 100,000 quantity scale and at most five decimal places.';
