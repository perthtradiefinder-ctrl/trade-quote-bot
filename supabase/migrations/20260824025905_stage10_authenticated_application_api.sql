-- Stage 10: authenticated, tenant-safe and idempotent application write API.

create table public.api_idempotency_keys (
  business_id uuid not null references public.businesses(id) on delete restrict,
  actor_user_id uuid not null,
  operation text not null check (operation in (
    'customer.upsert',
    'job.upsert',
    'quote.version.create'
  )),
  idempotency_key uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  response jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (business_id, actor_user_id, operation, idempotency_key),
  check ((response is null) = (completed_at is null))
);

create index api_idempotency_keys_business_created_idx
  on public.api_idempotency_keys (business_id, created_at desc, actor_user_id);

alter table public.api_idempotency_keys enable row level security;
alter table public.api_idempotency_keys force row level security;

revoke all on table public.api_idempotency_keys from public, anon, authenticated, service_role;

create or replace function private.jsonb_stable_stringify(p_value jsonb)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select case pg_catalog.jsonb_typeof(p_value)
    when 'array' then (
      select '[' || coalesce(pg_catalog.string_agg(
        private.jsonb_stable_stringify(element.value),
        ',' order by element.ordinality
      ), '') || ']'
      from pg_catalog.jsonb_array_elements(p_value) with ordinality as element(value, ordinality)
    )
    when 'object' then (
      select '{' || coalesce(pg_catalog.string_agg(
        pg_catalog.to_jsonb(entry.key)::text || ':' || private.jsonb_stable_stringify(entry.value),
        ',' order by entry.key
      ), '') || '}'
      from pg_catalog.jsonb_each(p_value) as entry(key, value)
    )
    else p_value::text
  end;
$$;

create or replace function private.request_hash(p_payload jsonb)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(private.jsonb_stable_stringify(p_payload), 'UTF8'),
      'sha256'
    ),
    'hex'
  );
$$;

create or replace function private.divide_round_half_up(
  p_numerator numeric,
  p_denominator bigint
)
returns bigint
language plpgsql
immutable
strict
parallel safe
set search_path = ''
as $$
begin
  if p_denominator <= 0 then
    raise exception using errcode = '22023', message = 'Invalid rounding denominator';
  end if;

  if p_numerator < 0 then
    return -pg_catalog.floor(
      (-p_numerator + (p_denominator::numeric / 2)) / p_denominator
    )::bigint;
  end if;

  return pg_catalog.floor(
    (p_numerator + (p_denominator::numeric / 2)) / p_denominator
  )::bigint;
end;
$$;

create or replace function private.claim_idempotency_key(
  p_business_id uuid,
  p_actor_user_id uuid,
  p_operation text,
  p_idempotency_key uuid,
  p_request_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_hash text;
  existing_response jsonb;
begin
  insert into public.api_idempotency_keys (
    business_id, actor_user_id, operation, idempotency_key, request_hash
  ) values (
    p_business_id, p_actor_user_id, p_operation, p_idempotency_key, p_request_hash
  )
  on conflict do nothing;

  if found then
    return null;
  end if;

  select ledger.request_hash, ledger.response
  into existing_hash, existing_response
  from public.api_idempotency_keys ledger
  where ledger.business_id = p_business_id
    and ledger.actor_user_id = p_actor_user_id
    and ledger.operation = p_operation
    and ledger.idempotency_key = p_idempotency_key;

  if existing_hash is distinct from p_request_hash then
    raise exception using
      errcode = '22023',
      message = 'Idempotency key was already used for another request';
  end if;

  if existing_response is null then
    raise exception using errcode = '55000', message = 'Request is already in progress';
  end if;

  return existing_response;
end;
$$;

create or replace function private.complete_idempotency_key(
  p_business_id uuid,
  p_actor_user_id uuid,
  p_operation text,
  p_idempotency_key uuid,
  p_response jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.api_idempotency_keys ledger
  set response = p_response, completed_at = pg_catalog.now()
  where ledger.business_id = p_business_id
    and ledger.actor_user_id = p_actor_user_id
    and ledger.operation = p_operation
    and ledger.idempotency_key = p_idempotency_key
    and ledger.response is null;
$$;

create or replace function public.api_upsert_customer(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_customer jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_customer_id uuid;
  requested_customer_id uuid;
  clean_name text;
  clean_email text;
  clean_phone text;
  clean_status text;
  normalized_request jsonb;
  request_hash text;
  result jsonb;
  created boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Customer write access is required';
  end if;

  if p_idempotency_key is null or pg_catalog.jsonb_typeof(p_customer) <> 'object' then
    raise exception using errcode = '22023', message = 'Customer request is invalid';
  end if;

  begin
    requested_customer_id := nullif(p_customer ->> 'id', '')::uuid;
  exception when invalid_text_representation then
    raise exception using errcode = '22023', message = 'Customer request is invalid';
  end;

  clean_name := trim(p_customer ->> 'displayName');
  clean_email := nullif(lower(trim(p_customer ->> 'email')), '');
  clean_phone := nullif(trim(p_customer ->> 'phone'), '');
  clean_status := coalesce(nullif(lower(trim(p_customer ->> 'status')), ''), 'active');

  if clean_name is null or char_length(clean_name) not between 2 and 160
    or (clean_email is not null and clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
    or (clean_phone is not null and char_length(clean_phone) not between 6 and 30)
    or clean_status not in ('active', 'archived') then
    raise exception using errcode = '22023', message = 'Customer request is invalid';
  end if;

  normalized_request := pg_catalog.jsonb_build_object(
    'id', requested_customer_id,
    'displayName', clean_name,
    'email', clean_email,
    'phone', clean_phone,
    'status', clean_status
  );
  request_hash := private.request_hash(normalized_request);
  result := private.claim_idempotency_key(
    p_business_id, caller_id, 'customer.upsert', p_idempotency_key, request_hash
  );
  if result is not null then
    return result;
  end if;

  created := requested_customer_id is null;
  target_customer_id := coalesce(requested_customer_id, gen_random_uuid());

  if created then
    insert into public.customers (
      id, business_id, display_name, email, phone, status
    ) values (
      target_customer_id, p_business_id, clean_name, clean_email, clean_phone, clean_status
    );
  else
    update public.customers customer
    set display_name = clean_name,
        email = clean_email,
        phone = clean_phone,
        status = clean_status
    where customer.id = target_customer_id
      and customer.business_id = p_business_id;

    if not found then
      raise exception using errcode = '42501', message = 'Customer is unavailable';
    end if;
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id,
    caller_id,
    case when created then 'customer.created' else 'customer.updated' end,
    'customer',
    target_customer_id::text,
    pg_catalog.jsonb_build_object('status', clean_status)
  );

  result := pg_catalog.jsonb_build_object(
    'customerId', target_customer_id,
    'created', created
  );
  perform private.complete_idempotency_key(
    p_business_id, caller_id, 'customer.upsert', p_idempotency_key, result
  );
  return result;
end;
$$;

create or replace function public.api_upsert_job(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_job jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_job_id uuid;
  requested_job_id uuid;
  target_customer_id uuid;
  clean_label text;
  clean_description text;
  clean_status text;
  normalized_request jsonb;
  request_hash text;
  result jsonb;
  created boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Job write access is required';
  end if;

  if p_idempotency_key is null or pg_catalog.jsonb_typeof(p_job) <> 'object' then
    raise exception using errcode = '22023', message = 'Job request is invalid';
  end if;

  begin
    requested_job_id := nullif(p_job ->> 'id', '')::uuid;
    target_customer_id := (p_job ->> 'customerId')::uuid;
  exception when invalid_text_representation or null_value_not_allowed then
    raise exception using errcode = '22023', message = 'Job request is invalid';
  end;

  clean_label := trim(p_job ->> 'label');
  clean_description := nullif(trim(p_job ->> 'description'), '');
  clean_status := coalesce(nullif(lower(trim(p_job ->> 'status')), ''), 'quoting');

  if target_customer_id is null
    or clean_label is null or char_length(clean_label) not between 2 and 160
    or (clean_description is not null and char_length(clean_description) not between 2 and 4000)
    or clean_status not in ('quoting', 'quoted', 'accepted', 'completed', 'cancelled') then
    raise exception using errcode = '22023', message = 'Job request is invalid';
  end if;

  if not exists (
    select 1 from public.customers customer
    where customer.business_id = p_business_id
      and customer.id = target_customer_id
  ) then
    raise exception using errcode = '42501', message = 'Customer is unavailable';
  end if;

  normalized_request := pg_catalog.jsonb_build_object(
    'id', requested_job_id,
    'customerId', target_customer_id,
    'label', clean_label,
    'description', clean_description,
    'status', clean_status
  );
  request_hash := private.request_hash(normalized_request);
  result := private.claim_idempotency_key(
    p_business_id, caller_id, 'job.upsert', p_idempotency_key, request_hash
  );
  if result is not null then
    return result;
  end if;

  created := requested_job_id is null;
  target_job_id := coalesce(requested_job_id, gen_random_uuid());

  if created then
    insert into public.jobs (
      id, business_id, customer_id, label, description, status
    ) values (
      target_job_id, p_business_id, target_customer_id, clean_label, clean_description, clean_status
    );
  else
    update public.jobs job
    set customer_id = target_customer_id,
        label = clean_label,
        description = clean_description,
        status = clean_status
    where job.id = target_job_id
      and job.business_id = p_business_id;

    if not found then
      raise exception using errcode = '42501', message = 'Job is unavailable';
    end if;
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id,
    caller_id,
    case when created then 'job.created' else 'job.updated' end,
    'job',
    target_job_id::text,
    pg_catalog.jsonb_build_object('customer_id', target_customer_id, 'status', clean_status)
  );

  result := pg_catalog.jsonb_build_object(
    'jobId', target_job_id,
    'created', created
  );
  perform private.complete_idempotency_key(
    p_business_id, caller_id, 'job.upsert', p_idempotency_key, result
  );
  return result;
end;
$$;

create or replace function public.api_create_quote_version(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_customer_id uuid,
  p_job_id uuid,
  p_calculation jsonb,
  p_document jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  calculation_input jsonb;
  calculation_lines jsonb;
  input_line jsonb;
  output_line jsonb;
  source_value jsonb;
  expected_version public.price_book_item_versions%rowtype;
  expected_input_lines jsonb := '[]'::jsonb;
  expected_output_lines jsonb := '[]'::jsonb;
  expected_input jsonb;
  expected_calculation jsonb;
  profile public.business_profiles%rowtype;
  settings public.business_pricing_settings%rowtype;
  line_index integer;
  line_id text;
  quantity_text text;
  quantity_microunits bigint;
  cost_quantity_microunits bigint;
  waste_basis_points integer;
  markup_basis_points integer;
  line_cost bigint;
  line_sell bigint;
  line_gst bigint;
  subtotal bigint := 0;
  gst_total bigint := 0;
  deposit_base bigint := 0;
  deposit_total bigint;
  total_cost bigint := 0;
  gross_profit bigint;
  gross_margin integer;
  request_hash text;
  pricing_input_hash text;
  result jsonb;
  target_quote_id uuid;
  target_snapshot_id uuid := gen_random_uuid();
  target_version_id uuid := gen_random_uuid();
  target_quote_number bigint;
  target_version_number integer;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Quote write access is required';
  end if;

  if p_idempotency_key is null or p_customer_id is null or p_job_id is null
    or pg_catalog.jsonb_typeof(p_calculation) <> 'object'
    or pg_catalog.jsonb_typeof(p_document) <> 'object' then
    raise exception using errcode = '22023', message = 'Quote request is invalid';
  end if;

  if not exists (
    select 1
    from public.jobs job
    where job.business_id = p_business_id
      and job.id = p_job_id
      and job.customer_id = p_customer_id
  ) then
    raise exception using errcode = '42501', message = 'Job is unavailable';
  end if;

  select business_profile.* into profile
  from public.business_profiles business_profile
  where business_profile.business_id = p_business_id;

  if not found then
    raise exception using errcode = '22023', message = 'Business pricing profile is unavailable';
  end if;

  select pricing_settings.* into settings
  from public.business_pricing_settings pricing_settings
  where pricing_settings.business_id = p_business_id;

  if not found then
    settings.default_markup_basis_points := 3000;
    settings.material_deposit_basis_points := 0;
  end if;

  calculation_input := p_calculation -> 'inputSnapshot';
  calculation_lines := p_calculation -> 'lines';

  if p_calculation ->> 'calculationVersion' <> 'pricing-v1'
    or pg_catalog.jsonb_typeof(calculation_input) <> 'object'
    or pg_catalog.jsonb_typeof(calculation_input -> 'lines') <> 'array'
    or pg_catalog.jsonb_typeof(calculation_lines) <> 'array'
    or pg_catalog.jsonb_array_length(calculation_input -> 'lines') not between 1 and 500
    or pg_catalog.jsonb_array_length(calculation_input -> 'lines')
      <> pg_catalog.jsonb_array_length(calculation_lines)
    or p_document ->> 'quantitiesConfirmed' <> 'true'
    or char_length(trim(p_document ->> 'customerMessage')) not between 1 and 12000
    or pg_catalog.jsonb_typeof(coalesce(p_document -> 'assumptions', '[]'::jsonb)) <> 'array'
    or pg_catalog.jsonb_typeof(coalesce(p_document -> 'internalNotes', '[]'::jsonb)) <> 'array'
    or pg_catalog.jsonb_typeof(coalesce(p_document -> 'confirmationItems', '[]'::jsonb)) <> 'array' then
    raise exception using errcode = '22023', message = 'Quote request is invalid';
  end if;

  for line_index in 0..pg_catalog.jsonb_array_length(calculation_input -> 'lines') - 1
  loop
    input_line := calculation_input -> 'lines' -> line_index;
    output_line := calculation_lines -> line_index;
    source_value := input_line -> 'source';
    line_id := trim(input_line ->> 'lineId');
    quantity_text := input_line ->> 'quantity';

    if pg_catalog.jsonb_typeof(input_line) <> 'object'
      or pg_catalog.jsonb_typeof(output_line) <> 'object'
      or pg_catalog.jsonb_typeof(source_value) <> 'object'
      or source_value ->> 'kind' <> 'price_book_item_version'
      or line_id is null or char_length(line_id) not between 1 and 100
      or quantity_text is null
      or quantity_text !~ '^(0|[1-9][0-9]*)([.][0-9]{0,5}[1-9])?$'
      or exists (
        select 1
        from pg_catalog.jsonb_array_elements(expected_input_lines) prior(value)
        where prior.value ->> 'lineId' = line_id
      ) then
      raise exception using errcode = '22023', message = 'Quote line is invalid';
    end if;

    begin
      quantity_microunits := (quantity_text::numeric * 1000000)::bigint;
      waste_basis_points := (input_line ->> 'wasteBasisPoints')::integer;
      markup_basis_points := (input_line ->> 'markupBasisPoints')::integer;

      select version.* into strict expected_version
      from public.price_book_item_versions version
      where version.business_id = p_business_id
        and version.item_id = (source_value ->> 'itemId')::uuid
        and version.version_number = (source_value ->> 'version')::integer;
    exception
      when invalid_text_representation or numeric_value_out_of_range or no_data_found then
        raise exception using errcode = '22023', message = 'Approved price-book version is required';
    end;

    if quantity_microunits <= 0 or quantity_microunits > 1000000000000000
      or not expected_version.is_active
      or waste_basis_points is distinct from expected_version.default_waste_basis_points
      or input_line ->> 'itemCode' is distinct from expected_version.item_code
      or input_line ->> 'itemName' is distinct from expected_version.item_name
      or input_line ->> 'itemType' is distinct from expected_version.item_type
      or input_line ->> 'unitCode' is distinct from expected_version.unit_code
      or (input_line ->> 'unitCostCentsExGst')::bigint is distinct from expected_version.unit_cost_cents_ex_gst
      or (input_line ->> 'gstApplicable')::boolean is distinct from expected_version.gst_applicable
      or input_line ->> 'pricingMode' not in ('fixed_sell', 'cost_plus')
      or (
        input_line ->> 'pricingMode' = 'fixed_sell'
        and (
          expected_version.unit_sell_cents_ex_gst is null
          or (input_line ->> 'unitSellCentsExGst')::bigint
            is distinct from expected_version.unit_sell_cents_ex_gst
          or input_line -> 'markupBasisPoints' <> 'null'::jsonb
        )
      )
      or (
        input_line ->> 'pricingMode' = 'cost_plus'
        and (
          input_line -> 'unitSellCentsExGst' <> 'null'::jsonb
          or markup_basis_points is distinct from settings.default_markup_basis_points
        )
      ) then
      raise exception using errcode = '22023', message = 'Quote line does not match its approved price-book version';
    end if;

    cost_quantity_microunits := private.divide_round_half_up(
      quantity_microunits::numeric * (10000 + waste_basis_points), 10000
    );
    line_cost := private.divide_round_half_up(
      cost_quantity_microunits::numeric * expected_version.unit_cost_cents_ex_gst, 1000000
    );

    if input_line ->> 'pricingMode' = 'fixed_sell' then
      line_sell := private.divide_round_half_up(
        quantity_microunits::numeric * expected_version.unit_sell_cents_ex_gst, 1000000
      );
      markup_basis_points := null;
    else
      line_sell := private.divide_round_half_up(
        line_cost::numeric * (10000 + markup_basis_points), 10000
      );
    end if;

    line_gst := case when profile.gst_registered and expected_version.gst_applicable
      then private.divide_round_half_up(line_sell::numeric * profile.gst_rate_basis_points, 10000)
      else 0
    end;

    expected_input_lines := expected_input_lines || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'lineId', line_id,
        'itemCode', expected_version.item_code,
        'itemName', expected_version.item_name,
        'itemType', expected_version.item_type,
        'unitCode', expected_version.unit_code,
        'quantity', quantity_text,
        'pricingMode', input_line ->> 'pricingMode',
        'unitCostCentsExGst', expected_version.unit_cost_cents_ex_gst,
        'unitSellCentsExGst', case when input_line ->> 'pricingMode' = 'fixed_sell'
          then expected_version.unit_sell_cents_ex_gst else null end,
        'wasteBasisPoints', waste_basis_points,
        'markupBasisPoints', markup_basis_points,
        'gstApplicable', expected_version.gst_applicable,
        'source', pg_catalog.jsonb_build_object(
          'kind', 'price_book_item_version',
          'itemId', expected_version.item_id,
          'version', expected_version.version_number
        )
      )
    );

    expected_output_lines := expected_output_lines || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'lineId', line_id,
        'itemCode', expected_version.item_code,
        'itemName', expected_version.item_name,
        'itemType', expected_version.item_type,
        'unitCode', expected_version.unit_code,
        'quantity', quantity_text,
        'quantityMicrounits', quantity_microunits::text,
        'costQuantityMicrounits', cost_quantity_microunits::text,
        'pricingMode', input_line ->> 'pricingMode',
        'unitCostCentsExGst', expected_version.unit_cost_cents_ex_gst,
        'unitSellCentsExGst', case when input_line ->> 'pricingMode' = 'fixed_sell'
          then expected_version.unit_sell_cents_ex_gst else null end,
        'wasteBasisPoints', waste_basis_points,
        'markupBasisPoints', markup_basis_points,
        'lineCostCentsExGst', line_cost,
        'lineSellCentsExGst', line_sell,
        'gstCents', line_gst,
        'lineTotalCentsIncGst', line_sell + line_gst,
        'gstApplicable', expected_version.gst_applicable,
        'source', pg_catalog.jsonb_build_object(
          'kind', 'price_book_item_version',
          'itemId', expected_version.item_id,
          'version', expected_version.version_number
        )
      )
    );

    subtotal := subtotal + line_sell;
    gst_total := gst_total + line_gst;
    total_cost := total_cost + line_cost;
    if expected_version.item_type = 'material' then
      deposit_base := deposit_base + line_sell + line_gst;
    end if;
  end loop;

  expected_input := pg_catalog.jsonb_build_object(
    'businessId', p_business_id,
    'currencyCode', 'AUD',
    'gstRegistered', profile.gst_registered,
    'gstRateBasisPoints', profile.gst_rate_basis_points,
    'defaultMarkupBasisPoints', settings.default_markup_basis_points,
    'depositBasisPoints', settings.material_deposit_basis_points,
    'depositItemTypes', pg_catalog.jsonb_build_array('material'),
    'lines', expected_input_lines
  );
  pricing_input_hash := private.request_hash(expected_input);
  deposit_total := private.divide_round_half_up(
    deposit_base::numeric * settings.material_deposit_basis_points, 10000
  );
  gross_profit := subtotal - total_cost;
  gross_margin := case when subtotal = 0 then null else
    private.divide_round_half_up(gross_profit::numeric * 10000, subtotal)::integer end;

  expected_calculation := pg_catalog.jsonb_build_object(
    'calculationVersion', 'pricing-v1',
    'inputHash', pricing_input_hash,
    'inputSnapshot', expected_input,
    'lines', expected_output_lines,
    'subtotalCentsExGst', subtotal,
    'gstCents', gst_total,
    'totalCentsIncGst', subtotal + gst_total,
    'depositCentsIncGst', deposit_total,
    'totalCostCentsExGst', total_cost,
    'grossProfitCentsExGst', gross_profit,
    'grossMarginBasisPoints', gross_margin,
    'costStatus', 'complete'
  );

  if p_calculation <> expected_calculation then
    raise exception using errcode = '22023', message = 'Pricing calculation did not pass deterministic validation';
  end if;

  request_hash := private.request_hash(pg_catalog.jsonb_build_object(
    'customerId', p_customer_id,
    'jobId', p_job_id,
    'calculation', expected_calculation,
    'document', p_document
  ));
  result := private.claim_idempotency_key(
    p_business_id, caller_id, 'quote.version.create', p_idempotency_key, request_hash
  );
  if result is not null then
    return result;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text, 0));

  select quote.id, quote.quote_number, quote.current_version_number + 1
  into target_quote_id, target_quote_number, target_version_number
  from public.quotes quote
  where quote.business_id = p_business_id and quote.job_id = p_job_id
  for update;

  if found then
    if exists (
      select 1 from public.quotes quote
      where quote.id = target_quote_id and quote.status = 'accepted'
    ) then
      raise exception using errcode = '55000', message = 'Accepted quotes cannot receive new versions';
    end if;
  else
    select coalesce(max(quote.quote_number), 0) + 1
    into target_quote_number
    from public.quotes quote
    where quote.business_id = p_business_id;
    target_quote_id := gen_random_uuid();
    target_version_number := 1;

    insert into public.quotes (
      id, business_id, job_id, quote_number, current_version_number
    ) values (
      target_quote_id, p_business_id, p_job_id, target_quote_number, 0
    );
  end if;

  insert into public.pricing_calculation_snapshots (
    id, business_id, engine_version, input_hash, input_snapshot, output_snapshot,
    subtotal_cents_ex_gst, gst_cents, total_cents_inc_gst, deposit_cents_inc_gst,
    cost_status, total_cost_cents_ex_gst, gross_profit_cents_ex_gst,
    gross_margin_basis_points, created_by_user_id
  ) values (
    target_snapshot_id, p_business_id, 'pricing-v1', pricing_input_hash,
    expected_input, expected_calculation, subtotal, gst_total, subtotal + gst_total,
    deposit_total, 'complete', total_cost, gross_profit, gross_margin, caller_id
  );

  insert into public.quote_versions (
    id, business_id, quote_id, version_number, pricing_calculation_snapshot_id,
    customer_message, assumptions, internal_notes, confirmation_items,
    payment_terms_snapshot, valid_until, created_by_user_id
  ) values (
    target_version_id, p_business_id, target_quote_id, target_version_number,
    target_snapshot_id, trim(p_document ->> 'customerMessage'),
    coalesce(p_document -> 'assumptions', '[]'::jsonb),
    coalesce(p_document -> 'internalNotes', '[]'::jsonb),
    coalesce(p_document -> 'confirmationItems', '[]'::jsonb),
    nullif(trim(p_document ->> 'paymentTerms'), ''),
    nullif(p_document ->> 'validUntil', '')::date,
    caller_id
  );

  for line_index in 0..pg_catalog.jsonb_array_length(expected_output_lines) - 1
  loop
    output_line := expected_output_lines -> line_index;
    source_value := output_line -> 'source';

    insert into public.quote_version_lines (
      business_id, quote_version_id, line_number, price_book_item_id,
      price_book_version_number, item_code, item_name, item_type, unit_code,
      quantity, pricing_mode, unit_cost_cents_ex_gst, unit_sell_cents_ex_gst,
      waste_basis_points, markup_basis_points, line_cost_cents_ex_gst,
      line_sell_cents_ex_gst, gst_cents, line_total_cents_inc_gst, gst_applicable
    ) values (
      p_business_id, target_version_id, line_index + 1,
      (source_value ->> 'itemId')::uuid, (source_value ->> 'version')::integer,
      output_line ->> 'itemCode', output_line ->> 'itemName',
      output_line ->> 'itemType', output_line ->> 'unitCode',
      (output_line ->> 'quantity')::numeric, output_line ->> 'pricingMode',
      (output_line ->> 'unitCostCentsExGst')::bigint,
      (output_line ->> 'unitSellCentsExGst')::bigint,
      (output_line ->> 'wasteBasisPoints')::integer,
      (output_line ->> 'markupBasisPoints')::integer,
      (output_line ->> 'lineCostCentsExGst')::bigint,
      (output_line ->> 'lineSellCentsExGst')::bigint,
      (output_line ->> 'gstCents')::bigint,
      (output_line ->> 'lineTotalCentsIncGst')::bigint,
      (output_line ->> 'gstApplicable')::boolean
    );
  end loop;

  update public.quotes
  set current_version_number = target_version_number, status = 'draft'
  where id = target_quote_id and business_id = p_business_id;

  update public.jobs
  set status = 'quoted'
  where id = p_job_id and business_id = p_business_id;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id,
    caller_id,
    'quote.version_created',
    'quote',
    target_quote_id::text,
    pg_catalog.jsonb_build_object(
      'quote_number', target_quote_number,
      'version_number', target_version_number,
      'quote_version_id', target_version_id,
      'pricing_snapshot_id', target_snapshot_id,
      'pricing_input_hash', pricing_input_hash,
      'quantities_confirmed', true
    )
  );

  result := pg_catalog.jsonb_build_object(
    'customerId', p_customer_id,
    'jobId', p_job_id,
    'quoteId', target_quote_id,
    'quoteNumber', target_quote_number,
    'versionId', target_version_id,
    'versionNumber', target_version_number,
    'pricingSnapshotId', target_snapshot_id,
    'inputHash', pricing_input_hash
  );
  perform private.complete_idempotency_key(
    p_business_id, caller_id, 'quote.version.create', p_idempotency_key, result
  );
  return result;
end;
$$;

revoke all on function private.jsonb_stable_stringify(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.request_hash(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.divide_round_half_up(numeric, bigint)
  from public, anon, authenticated, service_role;
revoke all on function private.claim_idempotency_key(uuid, uuid, text, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function private.complete_idempotency_key(uuid, uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

revoke all on function public.api_upsert_customer(uuid, uuid, jsonb)
  from public, anon;
revoke all on function public.api_upsert_job(uuid, uuid, jsonb)
  from public, anon;
revoke all on function public.api_create_quote_version(uuid, uuid, uuid, uuid, jsonb, jsonb)
  from public, anon;

grant execute on function public.api_upsert_customer(uuid, uuid, jsonb)
  to authenticated;
grant execute on function public.api_upsert_job(uuid, uuid, jsonb)
  to authenticated;
grant execute on function public.api_create_quote_version(uuid, uuid, uuid, uuid, jsonb, jsonb)
  to authenticated;
