-- Stage 18: supplier source imports create reviewable proposals; only an owner
-- can approve selected rows into new immutable price-book versions.

create table public.supplier_import_batches (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  supplier_name text not null check (char_length(pg_catalog.btrim(supplier_name)) between 2 and 160),
  source_kind text not null check (source_kind in ('file', 'url')),
  source_url text check (source_url is null or (char_length(source_url) between 10 and 2000 and source_url ~ '^https://[^[:space:]]+$')),
  source_date date not null check (source_date <= current_date + 1),
  gst_basis text not null check (gst_basis in ('exclusive', 'inclusive')),
  gst_rate_basis_points integer not null check (gst_rate_basis_points between 0 and 10000),
  bucket_id text check (bucket_id is null or bucket_id = 'quickquote-supplier-imports'),
  object_path text check (object_path is null or (char_length(object_path) between 10 and 800 and object_path !~ '(^|/)\.\.?(/|$)')),
  source_filename text check (source_filename is null or char_length(pg_catalog.btrim(source_filename)) between 1 and 240),
  source_mime_type text check (source_mime_type is null or source_mime_type in (
    'text/csv', 'text/tab-separated-values',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )),
  source_size_bytes bigint check (source_size_bytes is null or source_size_bytes between 1 and 5242880),
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  row_count integer not null check (row_count between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'partially_approved', 'approved')),
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (business_id, id),
  check (
    (source_kind = 'file' and bucket_id = 'quickquote-supplier-imports' and object_path is not null and source_filename is not null and source_mime_type is not null and source_size_bytes is not null)
    or
    (source_kind = 'url' and source_url is not null and bucket_id is null and object_path is null and source_filename is null and source_mime_type is null and source_size_bytes is null)
  ),
  check ((status = 'pending') = (reviewed_at is null))
);

create index supplier_import_batches_business_created_idx
  on public.supplier_import_batches (business_id, created_at desc, id);

create table public.supplier_price_proposals (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  batch_id uuid not null,
  item_id uuid not null,
  current_version_number integer not null check (current_version_number > 0),
  source_row_number integer not null check (source_row_number between 2 and 1000000),
  source_sku text check (source_sku is null or char_length(pg_catalog.btrim(source_sku)) between 1 and 100),
  source_description text not null check (char_length(source_description) between 1 and 500),
  source_unit_code text not null check (source_unit_code in (
    'each', 'pack', 'bag', 'pallet', 'roll', 'length', 'm', 'm2', 'm3', 'kg', 'tonne', 'hour', 'day', 'fixed'
  )),
  target_unit_code text not null check (target_unit_code in ('each', 'm', 'm2', 'm3', 'kg', 'tonne', 'hour', 'day', 'fixed')),
  source_price_cents bigint not null check (source_price_cents between 0 and 9000000000000000),
  source_price_cents_ex_gst bigint not null check (source_price_cents_ex_gst between 0 and 9000000000000000),
  target_units_per_source_unit_micros bigint not null check (target_units_per_source_unit_micros between 1 and 10000000000000),
  current_unit_cost_cents_ex_gst bigint not null check (current_unit_cost_cents_ex_gst between 0 and 9000000000000000),
  proposed_unit_cost_cents_ex_gst bigint not null check (proposed_unit_cost_cents_ex_gst between 0 and 9000000000000000),
  delta_basis_points bigint,
  large_change boolean not null,
  status text not null default 'pending' check (status in ('pending', 'approved')),
  approved_version_number integer check (approved_version_number is null or approved_version_number > 0),
  approved_by_user_id uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, batch_id, item_id),
  unique (business_id, batch_id, source_row_number),
  foreign key (business_id, batch_id)
    references public.supplier_import_batches(business_id, id) on delete restrict,
  foreign key (business_id, item_id)
    references public.price_book_items(business_id, id) on delete restrict,
  check (
    (status = 'pending' and approved_version_number is null and approved_by_user_id is null and approved_at is null)
    or
    (status = 'approved' and approved_version_number is not null and approved_by_user_id is not null and approved_at is not null)
  )
);

create index supplier_price_proposals_business_batch_status_idx
  on public.supplier_price_proposals (business_id, batch_id, status, item_id);

create index supplier_price_proposals_business_item_created_idx
  on public.supplier_price_proposals (business_id, item_id, created_at desc);

alter table public.supplier_import_batches enable row level security;
alter table public.supplier_import_batches force row level security;
alter table public.supplier_price_proposals enable row level security;
alter table public.supplier_price_proposals force row level security;

create policy supplier_import_batches_select_estimator
on public.supplier_import_batches for select to authenticated
using ((select private.has_business_role(business_id, array['owner', 'admin', 'estimator']::text[])));

create policy supplier_price_proposals_select_estimator
on public.supplier_price_proposals for select to authenticated
using ((select private.has_business_role(business_id, array['owner', 'admin', 'estimator']::text[])));

revoke all on table public.supplier_import_batches from public, anon, authenticated, service_role;
revoke all on table public.supplier_price_proposals from public, anon, authenticated, service_role;
grant select on table public.supplier_import_batches to authenticated;
grant select on table public.supplier_price_proposals to authenticated;
grant select, insert, update on table public.supplier_import_batches to service_role;
grant select, insert, update on table public.supplier_price_proposals to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'quickquote-supplier-imports', 'quickquote-supplier-imports', false, 5242880,
  array[
    'text/csv', 'text/tab-separated-values',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.supplier_import_path_has_role(
  p_object_name text,
  p_allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and pg_catalog.split_part(p_object_name, '/', 2) = (select auth.uid())::text
    and exists (
      select 1 from public.businesses business
      where business.id::text = pg_catalog.split_part(p_object_name, '/', 1)
        and private.has_business_role(business.id, p_allowed_roles)
    )
    and pg_catalog.split_part(p_object_name, '/', 3) ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
$$;

revoke all on function private.supplier_import_path_has_role(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function private.supplier_import_path_has_role(text, text[])
  to authenticated;

create policy quickquote_supplier_imports_select_estimator
on storage.objects for select to authenticated
using (
  bucket_id = 'quickquote-supplier-imports'
  and (select private.supplier_import_path_has_role(name, array['owner', 'admin', 'estimator']::text[]))
);

create policy quickquote_supplier_imports_insert_estimator
on storage.objects for insert to authenticated
with check (
  bucket_id = 'quickquote-supplier-imports'
  and owner_id = (select auth.uid())::text
  and (select private.supplier_import_path_has_role(name, array['owner', 'admin', 'estimator']::text[]))
);

create or replace function public.api_create_supplier_import(
  p_business_id uuid,
  p_batch_id uuid,
  p_source jsonb,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_supplier_name text;
  clean_source_kind text;
  clean_source_url text;
  clean_source_date date;
  clean_gst_basis text;
  profile_gst_rate integer;
  clean_bucket_id text;
  clean_object_path text;
  clean_filename text;
  clean_mime text;
  clean_size bigint;
  clean_checksum text;
  normalized_source jsonb;
  normalized_rows jsonb := '[]'::jsonb;
  normalized_request jsonb;
  request_hash text;
  existing_hash text;
  existing_status text;
  row_value jsonb;
  row_id uuid;
  row_item_id uuid;
  row_number integer;
  row_sku text;
  row_description text;
  row_source_unit text;
  row_source_price bigint;
  row_factor bigint;
  current_version integer;
  current_unit text;
  current_cost bigint;
  source_ex_gst bigint;
  proposed_cost bigint;
  delta_bp bigint;
  proposal_count integer := 0;
begin
  if caller_id is null then raise exception using errcode = '42501', message = 'Authentication is required'; end if;
  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Supplier import access is required';
  end if;
  if p_batch_id is null or pg_catalog.jsonb_typeof(p_source) <> 'object' or pg_catalog.jsonb_typeof(p_rows) <> 'array'
    or pg_catalog.jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'Supplier import request is invalid';
  end if;

  clean_supplier_name := pg_catalog.btrim(p_source ->> 'supplierName');
  clean_source_kind := pg_catalog.lower(pg_catalog.btrim(p_source ->> 'sourceKind'));
  clean_source_url := nullif(pg_catalog.btrim(p_source ->> 'sourceUrl'), '');
  clean_gst_basis := pg_catalog.lower(pg_catalog.btrim(p_source ->> 'gstBasis'));
  clean_bucket_id := nullif(pg_catalog.btrim(p_source ->> 'bucketId'), '');
  clean_object_path := nullif(pg_catalog.btrim(p_source ->> 'objectPath'), '');
  clean_filename := nullif(pg_catalog.btrim(p_source ->> 'filename'), '');
  clean_mime := nullif(pg_catalog.lower(pg_catalog.btrim(p_source ->> 'mimeType')), '');
  clean_checksum := pg_catalog.lower(pg_catalog.btrim(p_source ->> 'sha256'));
  begin
    clean_source_date := (p_source ->> 'sourceDate')::date;
    clean_size := nullif(p_source ->> 'sizeBytes', '')::bigint;
  exception when invalid_text_representation or datetime_field_overflow then
    raise exception using errcode = '22023', message = 'Supplier source metadata is invalid';
  end;
  select profile.gst_rate_basis_points into profile_gst_rate
  from public.business_profiles profile where profile.business_id = p_business_id;

  if char_length(clean_supplier_name) not between 2 and 160
    or clean_source_kind not in ('file', 'url')
    or clean_source_date is null or clean_source_date > current_date + 1
    or clean_gst_basis not in ('exclusive', 'inclusive')
    or profile_gst_rate is null
    or clean_checksum !~ '^[0-9a-f]{64}$'
    or (clean_source_kind = 'url' and (
      clean_source_url is null or clean_source_url !~ '^https://[^[:space:]]+$'
      or clean_bucket_id is not null or clean_object_path is not null or clean_filename is not null or clean_mime is not null or clean_size is not null
    ))
    or (clean_source_kind = 'file' and (
      clean_bucket_id <> 'quickquote-supplier-imports' or clean_object_path is null
      or pg_catalog.split_part(clean_object_path, '/', 1) <> p_business_id::text
      or pg_catalog.split_part(clean_object_path, '/', 2) <> caller_id::text
      or pg_catalog.split_part(clean_object_path, '/', 3) <> p_batch_id::text
      or clean_filename is null or char_length(clean_filename) > 240
      or clean_mime not in ('text/csv', 'text/tab-separated-values', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      or clean_size not between 1 and 5242880
    )) then
    raise exception using errcode = '22023', message = 'Supplier source metadata is invalid';
  end if;

  normalized_source := pg_catalog.jsonb_build_object(
    'supplierName', clean_supplier_name, 'sourceKind', clean_source_kind,
    'sourceUrl', clean_source_url, 'sourceDate', clean_source_date,
    'gstBasis', clean_gst_basis, 'gstRateBasisPoints', profile_gst_rate,
    'bucketId', clean_bucket_id, 'objectPath', clean_object_path,
    'filename', clean_filename, 'mimeType', clean_mime, 'sizeBytes', clean_size,
    'sha256', clean_checksum
  );

  for row_value in select value from pg_catalog.jsonb_array_elements(p_rows)
  loop
    if pg_catalog.jsonb_typeof(row_value) <> 'object' then raise exception using errcode = '22023', message = 'Supplier row is invalid'; end if;
    begin
      row_id := (row_value ->> 'proposalId')::uuid;
      row_item_id := (row_value ->> 'itemId')::uuid;
      row_number := (row_value ->> 'sourceRowNumber')::integer;
      row_source_price := (row_value ->> 'sourcePriceCents')::bigint;
      row_factor := (row_value ->> 'targetUnitsPerSourceUnitMicros')::bigint;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = '22023', message = 'Supplier row is invalid';
    end;
    row_sku := nullif(pg_catalog.btrim(row_value ->> 'sourceCode'), '');
    row_description := pg_catalog.btrim(row_value ->> 'sourceDescription');
    row_source_unit := pg_catalog.lower(pg_catalog.btrim(row_value ->> 'sourceUnitCode'));
    if row_id is null or row_item_id is null or row_number < 2
      or char_length(row_description) not between 1 and 500
      or (row_sku is not null and char_length(row_sku) > 100)
      or row_source_unit not in ('each', 'pack', 'bag', 'pallet', 'roll', 'length', 'm', 'm2', 'm3', 'kg', 'tonne', 'hour', 'day', 'fixed')
      or row_source_price not between 0 and 9000000000000000
      or row_factor not between 1 and 10000000000000 then
      raise exception using errcode = '22023', message = 'Supplier row is invalid';
    end if;
    select item.current_version, item.unit_code, item.unit_cost_cents_ex_gst
    into current_version, current_unit, current_cost
    from public.price_book_items item
    where item.business_id = p_business_id and item.id = row_item_id and item.is_active;
    if current_version is null then raise exception using errcode = '22023', message = 'Approved price-book item is unavailable'; end if;

    source_ex_gst := case when clean_gst_basis = 'inclusive'
      then private.divide_round_half_up(row_source_price::numeric * 10000, 10000 + profile_gst_rate)
      else row_source_price end;
    proposed_cost := private.divide_round_half_up(source_ex_gst::numeric * 1000000, row_factor);
    delta_bp := case when current_cost = 0 then null
      else private.divide_round_half_up((proposed_cost - current_cost)::numeric * 10000, current_cost) end;
    normalized_rows := normalized_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'proposalId', row_id, 'itemId', row_item_id, 'sourceRowNumber', row_number,
      'sourceCode', row_sku, 'sourceDescription', row_description,
      'sourceUnitCode', row_source_unit, 'sourcePriceCents', row_source_price,
      'targetUnitsPerSourceUnitMicros', row_factor
    ));
  end loop;

  normalized_request := pg_catalog.jsonb_build_object('source', normalized_source, 'rows', normalized_rows);
  request_hash := private.request_hash(normalized_request);
  select batch.request_hash, batch.status into existing_hash, existing_status from public.supplier_import_batches batch
  where batch.business_id = p_business_id and batch.id = p_batch_id;
  if existing_hash is not null then
    if existing_hash <> request_hash then raise exception using errcode = '22023', message = 'Supplier batch ID was already used'; end if;
    return pg_catalog.jsonb_build_object('batchId', p_batch_id, 'rowCount', pg_catalog.jsonb_array_length(normalized_rows), 'status', existing_status);
  end if;

  insert into public.supplier_import_batches (
    id, business_id, supplier_name, source_kind, source_url, source_date,
    gst_basis, gst_rate_basis_points, bucket_id, object_path, source_filename,
    source_mime_type, source_size_bytes, source_sha256, request_hash, row_count,
    created_by_user_id
  ) values (
    p_batch_id, p_business_id, clean_supplier_name, clean_source_kind, clean_source_url,
    clean_source_date, clean_gst_basis, profile_gst_rate, clean_bucket_id,
    clean_object_path, clean_filename, clean_mime, clean_size, clean_checksum,
    request_hash, pg_catalog.jsonb_array_length(normalized_rows), caller_id
  );

  for row_value in select value from pg_catalog.jsonb_array_elements(normalized_rows)
  loop
    row_id := (row_value ->> 'proposalId')::uuid;
    row_item_id := (row_value ->> 'itemId')::uuid;
    row_number := (row_value ->> 'sourceRowNumber')::integer;
    row_sku := nullif(row_value ->> 'sourceCode', '');
    row_description := row_value ->> 'sourceDescription';
    row_source_unit := row_value ->> 'sourceUnitCode';
    row_source_price := (row_value ->> 'sourcePriceCents')::bigint;
    row_factor := (row_value ->> 'targetUnitsPerSourceUnitMicros')::bigint;
    select item.current_version, item.unit_code, item.unit_cost_cents_ex_gst
    into current_version, current_unit, current_cost
    from public.price_book_items item
    where item.business_id = p_business_id and item.id = row_item_id and item.is_active;
    source_ex_gst := case when clean_gst_basis = 'inclusive'
      then private.divide_round_half_up(row_source_price::numeric * 10000, 10000 + profile_gst_rate)
      else row_source_price end;
    proposed_cost := private.divide_round_half_up(source_ex_gst::numeric * 1000000, row_factor);
    delta_bp := case when current_cost = 0 then null
      else private.divide_round_half_up((proposed_cost - current_cost)::numeric * 10000, current_cost) end;
    insert into public.supplier_price_proposals (
      id, business_id, batch_id, item_id, current_version_number,
      source_row_number, source_sku, source_description, source_unit_code,
      target_unit_code, source_price_cents, source_price_cents_ex_gst,
      target_units_per_source_unit_micros, current_unit_cost_cents_ex_gst,
      proposed_unit_cost_cents_ex_gst, delta_basis_points, large_change
    ) values (
      row_id, p_business_id, p_batch_id, row_item_id, current_version,
      row_number, row_sku, row_description, row_source_unit, current_unit,
      row_source_price, source_ex_gst, row_factor, current_cost, proposed_cost,
      delta_bp, delta_bp is null or pg_catalog.abs(delta_bp) >= 2000
    );
    proposal_count := proposal_count + 1;
  end loop;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'supplier.import.proposed', 'supplier_import', p_batch_id::text,
    pg_catalog.jsonb_build_object('supplierName', clean_supplier_name, 'sourceDate', clean_source_date, 'rowCount', proposal_count)
  );
  return pg_catalog.jsonb_build_object('batchId', p_batch_id, 'rowCount', proposal_count, 'status', 'pending');
end;
$$;

create or replace function public.api_approve_supplier_price_updates(
  p_business_id uuid,
  p_batch_id uuid,
  p_proposal_ids uuid[],
  p_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  batch_record record;
  proposal_record record;
  new_version integer;
  matched_count integer;
  approved_versions jsonb := '[]'::jsonb;
begin
  if caller_id is null then raise exception using errcode = '42501', message = 'Authentication is required'; end if;
  if not private.has_business_role(p_business_id, array['owner']) then
    raise exception using errcode = '42501', message = 'Owner approval is required';
  end if;
  if not coalesce(p_confirmed, false) or p_proposal_ids is null or pg_catalog.cardinality(p_proposal_ids) not between 1 and 500
    or (select pg_catalog.count(*) from pg_catalog.unnest(p_proposal_ids) id)
      <> (select pg_catalog.count(distinct id) from pg_catalog.unnest(p_proposal_ids) id) then
    raise exception using errcode = '22023', message = 'Supplier approval is invalid';
  end if;
  select batch.* into batch_record from public.supplier_import_batches batch
  where batch.business_id = p_business_id and batch.id = p_batch_id for update;
  if batch_record.id is null then raise exception using errcode = '42501', message = 'Supplier batch is unavailable'; end if;
  select pg_catalog.count(*) into matched_count from public.supplier_price_proposals proposal
  where proposal.business_id = p_business_id and proposal.batch_id = p_batch_id
    and proposal.id = any(p_proposal_ids) and proposal.status = 'pending';
  if matched_count <> pg_catalog.cardinality(p_proposal_ids) then
    raise exception using errcode = '55000', message = 'Supplier proposal is stale or unavailable';
  end if;

  for proposal_record in
    select proposal.*, item.current_version, item.category_id, item.item_code,
      item.item_name, item.description, item.item_type, item.unit_code,
      item.unit_sell_cents_ex_gst, item.gst_applicable,
      item.default_waste_basis_points, item.supplier_sku, item.is_active,
      version.category_name
    from public.supplier_price_proposals proposal
    join public.price_book_items item
      on item.business_id = proposal.business_id and item.id = proposal.item_id
    join public.price_book_item_versions version
      on version.business_id = item.business_id and version.item_id = item.id
     and version.version_number = item.current_version
    where proposal.business_id = p_business_id and proposal.batch_id = p_batch_id
      and proposal.id = any(p_proposal_ids)
    order by proposal.item_id
    for update of proposal, item
  loop
    if proposal_record.current_version <> proposal_record.current_version_number then
      raise exception using errcode = '55000', message = 'Approved price-book version changed during review';
    end if;
    new_version := proposal_record.current_version + 1;
    insert into public.price_book_item_versions (
      business_id, item_id, version_number, category_id, category_name,
      item_code, item_name, description, item_type, unit_code,
      unit_cost_cents_ex_gst, unit_sell_cents_ex_gst, gst_applicable,
      default_waste_basis_points, supplier_name, supplier_sku, is_active,
      changed_by_user_id
    ) values (
      p_business_id, proposal_record.item_id, new_version,
      proposal_record.category_id, proposal_record.category_name,
      proposal_record.item_code, proposal_record.item_name,
      proposal_record.description, proposal_record.item_type,
      proposal_record.unit_code, proposal_record.proposed_unit_cost_cents_ex_gst,
      proposal_record.unit_sell_cents_ex_gst, proposal_record.gst_applicable,
      proposal_record.default_waste_basis_points, batch_record.supplier_name,
      coalesce(proposal_record.source_sku, proposal_record.supplier_sku),
      proposal_record.is_active, caller_id
    );
    update public.price_book_items item set
      unit_cost_cents_ex_gst = proposal_record.proposed_unit_cost_cents_ex_gst,
      supplier_name = batch_record.supplier_name,
      supplier_sku = coalesce(proposal_record.source_sku, proposal_record.supplier_sku),
      current_version = new_version
    where item.business_id = p_business_id and item.id = proposal_record.item_id;
    update public.supplier_price_proposals proposal set
      status = 'approved', approved_version_number = new_version,
      approved_by_user_id = caller_id, approved_at = pg_catalog.now()
    where proposal.business_id = p_business_id and proposal.id = proposal_record.id;
    insert into public.business_audit_events (
      business_id, actor_user_id, action, entity_type, entity_id, event_data
    ) values (
      p_business_id, caller_id, 'supplier.price_update.approved', 'price_book_item', proposal_record.item_id::text,
      pg_catalog.jsonb_build_object(
        'batchId', p_batch_id, 'proposalId', proposal_record.id,
        'oldVersion', proposal_record.current_version_number, 'newVersion', new_version,
        'oldCostCentsExGst', proposal_record.current_unit_cost_cents_ex_gst,
        'newCostCentsExGst', proposal_record.proposed_unit_cost_cents_ex_gst,
        'deltaBasisPoints', proposal_record.delta_basis_points,
        'largeChange', proposal_record.large_change
      )
    );
    approved_versions := approved_versions || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'proposalId', proposal_record.id, 'itemId', proposal_record.item_id, 'version', new_version
    ));
  end loop;

  update public.supplier_import_batches batch set
    status = case when exists (
      select 1 from public.supplier_price_proposals proposal
      where proposal.business_id = p_business_id and proposal.batch_id = p_batch_id and proposal.status = 'pending'
    ) then 'partially_approved' else 'approved' end,
    reviewed_at = pg_catalog.now()
  where batch.business_id = p_business_id and batch.id = p_batch_id;
  return pg_catalog.jsonb_build_object('batchId', p_batch_id, 'approved', approved_versions);
end;
$$;

revoke all on function public.api_create_supplier_import(uuid, uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.api_approve_supplier_price_updates(uuid, uuid, uuid[], boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.api_create_supplier_import(uuid, uuid, jsonb, jsonb)
  to authenticated;
grant execute on function public.api_approve_supplier_price_updates(uuid, uuid, uuid[], boolean)
  to authenticated;
