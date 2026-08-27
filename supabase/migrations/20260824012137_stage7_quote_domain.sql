-- Stage 7: tenant-scoped customer, job and immutable quote-document domain.

alter table public.price_book_item_versions
  add constraint price_book_item_versions_business_item_version_key
  unique (business_id, item_id, version_number);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  display_name text not null check (char_length(trim(display_name)) between 2 and 160),
  email text check (
    email is null or email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  phone text check (phone is null or char_length(trim(phone)) between 6 and 30),
  status text not null default 'active' check (status in ('active', 'archived')),
  external_source text check (
    external_source is null or external_source in ('telegram_google_drive', 'manual', 'import')
  ),
  external_id text check (external_id is null or char_length(trim(external_id)) between 1 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  check ((external_source is null) = (external_id is null))
);

create unique index customers_business_external_uidx
  on public.customers (business_id, external_source, external_id)
  where external_id is not null;

create index customers_business_status_name_idx
  on public.customers (business_id, status, display_name, id);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  customer_id uuid not null,
  label text not null check (char_length(trim(label)) between 2 and 160),
  description text check (description is null or char_length(trim(description)) between 2 and 4000),
  status text not null default 'quoting' check (
    status in ('quoting', 'quoted', 'accepted', 'completed', 'cancelled')
  ),
  external_source text check (
    external_source is null or external_source in ('telegram_google_drive', 'manual', 'import')
  ),
  external_id text check (external_id is null or char_length(trim(external_id)) between 1 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, customer_id)
    references public.customers(business_id, id)
    on delete restrict,
  check ((external_source is null) = (external_id is null))
);

create unique index jobs_business_external_uidx
  on public.jobs (business_id, external_source, external_id)
  where external_id is not null;

create index jobs_business_customer_status_idx
  on public.jobs (business_id, customer_id, status, created_at desc, id);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  job_id uuid not null,
  quote_number bigint not null check (quote_number > 0),
  status text not null default 'draft' check (
    status in ('draft', 'sent', 'accepted', 'declined', 'void')
  ),
  current_version_number integer not null default 0 check (current_version_number >= 0),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, quote_number),
  unique (business_id, job_id),
  foreign key (business_id, job_id)
    references public.jobs(business_id, id)
    on delete restrict,
  check ((status = 'accepted') = (accepted_at is not null))
);

create index quotes_business_status_updated_idx
  on public.quotes (business_id, status, updated_at desc, id);

create table public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  version_number integer not null check (version_number > 0),
  pricing_calculation_snapshot_id uuid not null,
  customer_message text not null check (char_length(trim(customer_message)) between 1 and 12000),
  assumptions jsonb not null default '[]'::jsonb check (jsonb_typeof(assumptions) = 'array'),
  internal_notes jsonb not null default '[]'::jsonb check (jsonb_typeof(internal_notes) = 'array'),
  confirmation_items jsonb not null default '[]'::jsonb check (jsonb_typeof(confirmation_items) = 'array'),
  payment_terms_snapshot text,
  valid_until date,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (quote_id, version_number),
  unique (pricing_calculation_snapshot_id),
  foreign key (business_id, quote_id)
    references public.quotes(business_id, id)
    on delete restrict,
  foreign key (business_id, pricing_calculation_snapshot_id)
    references public.pricing_calculation_snapshots(business_id, id)
    on delete restrict,
  check (
    payment_terms_snapshot is null
    or char_length(trim(payment_terms_snapshot)) between 2 and 2000
  )
);

create index quote_versions_business_quote_created_idx
  on public.quote_versions (business_id, quote_id, version_number desc);

create table public.quote_version_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_version_id uuid not null,
  line_number integer not null check (line_number between 1 and 500),
  price_book_item_id uuid not null,
  price_book_version_number integer not null check (price_book_version_number > 0),
  item_code text not null,
  item_name text not null,
  item_type text not null check (
    item_type in ('material', 'labour', 'equipment', 'subcontractor', 'disposal', 'fee')
  ),
  unit_code text not null check (
    unit_code in ('each', 'm', 'm2', 'm3', 'kg', 'tonne', 'hour', 'day', 'fixed')
  ),
  quantity numeric(20, 6) not null check (quantity > 0),
  pricing_mode text not null check (pricing_mode in ('fixed_sell', 'cost_plus')),
  unit_cost_cents_ex_gst bigint,
  unit_sell_cents_ex_gst bigint,
  waste_basis_points integer not null check (waste_basis_points between 0 and 10000),
  markup_basis_points integer,
  line_cost_cents_ex_gst bigint,
  line_sell_cents_ex_gst bigint not null check (line_sell_cents_ex_gst >= 0),
  gst_cents bigint not null check (gst_cents >= 0),
  line_total_cents_inc_gst bigint not null check (line_total_cents_inc_gst >= 0),
  gst_applicable boolean not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (quote_version_id, line_number),
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id)
    on delete restrict,
  foreign key (business_id, price_book_item_id, price_book_version_number)
    references public.price_book_item_versions(business_id, item_id, version_number)
    on delete restrict,
  check (unit_cost_cents_ex_gst is null or unit_cost_cents_ex_gst >= 0),
  check (unit_sell_cents_ex_gst is null or unit_sell_cents_ex_gst >= 0),
  check (line_cost_cents_ex_gst is null or line_cost_cents_ex_gst >= 0),
  check (markup_basis_points is null or markup_basis_points between 0 and 100000),
  check (line_total_cents_inc_gst = line_sell_cents_ex_gst + gst_cents),
  check (
    (pricing_mode = 'fixed_sell' and unit_sell_cents_ex_gst is not null and markup_basis_points is null)
    or
    (pricing_mode = 'cost_plus' and unit_cost_cents_ex_gst is not null and unit_sell_cents_ex_gst is null and markup_basis_points is not null)
  )
);

create index quote_version_lines_business_version_idx
  on public.quote_version_lines (business_id, quote_version_id, line_number);

create table public.quote_acceptances (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  quote_version_id uuid not null,
  accepted_by_name text not null check (char_length(trim(accepted_by_name)) between 2 and 160),
  accepted_by_email text check (
    accepted_by_email is null
    or accepted_by_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  acceptance_method text not null check (
    acceptance_method in ('customer_link', 'email', 'written', 'verbal_recorded')
  ),
  recorded_by_user_id uuid not null,
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (quote_id),
  unique (quote_version_id),
  foreign key (business_id, quote_id)
    references public.quotes(business_id, id)
    on delete restrict,
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id)
    on delete restrict
);

create index quote_acceptances_business_accepted_idx
  on public.quote_acceptances (business_id, accepted_at desc, id);

create trigger customers_set_updated_at
before update on public.customers
for each row execute function private.set_updated_at();

create trigger jobs_set_updated_at
before update on public.jobs
for each row execute function private.set_updated_at();

create trigger quotes_set_updated_at
before update on public.quotes
for each row execute function private.set_updated_at();

create or replace function private.prevent_quote_document_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '55000',
    message = 'Quote versions, lines and acceptances are immutable';
end;
$$;

create trigger quote_versions_immutable
before update or delete on public.quote_versions
for each row execute function private.prevent_quote_document_mutation();

create trigger quote_version_lines_immutable
before update or delete on public.quote_version_lines
for each row execute function private.prevent_quote_document_mutation();

create trigger quote_acceptances_immutable
before update or delete on public.quote_acceptances
for each row execute function private.prevent_quote_document_mutation();

alter table public.customers enable row level security;
alter table public.customers force row level security;
alter table public.jobs enable row level security;
alter table public.jobs force row level security;
alter table public.quotes enable row level security;
alter table public.quotes force row level security;
alter table public.quote_versions enable row level security;
alter table public.quote_versions force row level security;
alter table public.quote_version_lines enable row level security;
alter table public.quote_version_lines force row level security;
alter table public.quote_acceptances enable row level security;
alter table public.quote_acceptances force row level security;

create policy customers_select_member on public.customers
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy jobs_select_member on public.jobs
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy quotes_select_member on public.quotes
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy quote_versions_select_member on public.quote_versions
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy quote_version_lines_select_member on public.quote_version_lines
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy quote_acceptances_select_member on public.quote_acceptances
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.customers from public, anon, authenticated, service_role;
revoke all on table public.jobs from public, anon, authenticated, service_role;
revoke all on table public.quotes from public, anon, authenticated, service_role;
revoke all on table public.quote_versions from public, anon, authenticated, service_role;
revoke all on table public.quote_version_lines from public, anon, authenticated, service_role;
revoke all on table public.quote_acceptances from public, anon, authenticated, service_role;

grant select on table public.customers, public.jobs, public.quotes,
  public.quote_versions, public.quote_version_lines, public.quote_acceptances
  to authenticated;

grant select, insert, update on table public.customers, public.jobs, public.quotes
  to service_role;
grant select, insert on table public.quote_versions, public.quote_version_lines,
  public.quote_acceptances to service_role;

grant select on table public.businesses, public.business_members, public.business_profiles,
  public.business_pricing_settings, public.price_book_items, public.price_book_item_versions
  to service_role;
grant insert on table public.business_audit_events to service_role;
grant usage, select on sequence public.business_audit_events_id_seq to service_role;

create or replace function public.get_business_quote_context(p_business_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if current_user <> 'service_role' then
    raise exception using errcode = '42501', message = 'Trusted server access is required';
  end if;

  if not exists (
    select 1 from public.businesses business
    where business.id = p_business_id and business.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'Active business is required';
  end if;

  if not exists (
    select 1 from public.business_profiles profile where profile.business_id = p_business_id
  ) then
    raise exception using errcode = '22023', message = 'Business profile is required';
  end if;

  select jsonb_build_object(
    'businessId', profile.business_id,
    'currencyCode', profile.currency_code,
    'gstRegistered', profile.gst_registered,
    'gstRateBasisPoints', profile.gst_rate_basis_points,
    'defaultMarkupBasisPoints', coalesce(settings.default_markup_basis_points, 3000),
    'depositBasisPoints', coalesce(settings.material_deposit_basis_points, 0),
    'depositItemTypes', jsonb_build_array('material'),
    'quoteNumberPrefix', profile.quote_number_prefix,
    'defaultQuoteValidDays', profile.default_quote_valid_days,
    'paymentTerms', profile.payment_terms,
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'itemId', version.item_id,
          'version', version.version_number,
          'itemCode', version.item_code,
          'itemName', version.item_name,
          'description', version.description,
          'itemType', version.item_type,
          'unitCode', version.unit_code,
          'unitCostCentsExGst', version.unit_cost_cents_ex_gst,
          'unitSellCentsExGst', version.unit_sell_cents_ex_gst,
          'gstApplicable', version.gst_applicable,
          'wasteBasisPoints', version.default_waste_basis_points
        ) order by version.item_code
      )
      from public.price_book_items item
      join public.price_book_item_versions version
        on version.item_id = item.id and version.version_number = item.current_version
      where item.business_id = p_business_id and item.is_active
    ), '[]'::jsonb)
  )
  into result
  from public.business_profiles profile
  left join public.business_pricing_settings settings
    on settings.business_id = profile.business_id
  where profile.business_id = p_business_id;

  return result;
end;
$$;

create or replace function public.persist_quote_draft(
  p_business_id uuid,
  p_customer jsonb,
  p_job jsonb,
  p_calculation jsonb,
  p_document jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor_user_id uuid;
  target_customer_id uuid;
  target_job_id uuid;
  target_quote_id uuid;
  target_snapshot_id uuid := gen_random_uuid();
  target_version_id uuid := gen_random_uuid();
  target_quote_number bigint;
  target_version_number integer;
  calculation_input jsonb := p_calculation -> 'inputSnapshot';
  calculation_lines jsonb := p_calculation -> 'lines';
  line_value jsonb;
  source_value jsonb;
  expected_version public.price_book_item_versions%rowtype;
  line_index integer := 0;
  calculated_subtotal bigint := 0;
  calculated_gst bigint := 0;
  customer_external_source text := nullif(trim(p_customer ->> 'externalSource'), '');
  customer_external_id text := nullif(trim(p_customer ->> 'externalId'), '');
  job_external_source text := nullif(trim(p_job ->> 'externalSource'), '');
  job_external_id text := nullif(trim(p_job ->> 'externalId'), '');
begin
  if current_user <> 'service_role' then
    raise exception using errcode = '42501', message = 'Trusted server access is required';
  end if;

  select member.user_id into actor_user_id
  from public.business_members member
  join public.businesses business on business.id = member.business_id
  where member.business_id = p_business_id
    and member.status = 'active'
    and member.member_role in ('owner', 'admin')
    and business.status = 'active'
  order by case member.member_role when 'owner' then 0 else 1 end, member.created_at, member.user_id
  limit 1;

  if actor_user_id is null then
    raise exception using errcode = '22023', message = 'Active business owner or admin is required';
  end if;

  if jsonb_typeof(p_customer) <> 'object'
    or char_length(trim(p_customer ->> 'displayName')) not between 2 and 160
    or customer_external_source is null
    or customer_external_id is null then
    raise exception using errcode = '22023', message = 'Customer identity is invalid';
  end if;

  if jsonb_typeof(p_job) <> 'object'
    or char_length(trim(p_job ->> 'label')) not between 2 and 160
    or job_external_source is null
    or job_external_id is null then
    raise exception using errcode = '22023', message = 'Job identity is invalid';
  end if;

  if jsonb_typeof(p_calculation) <> 'object'
    or jsonb_typeof(calculation_input) <> 'object'
    or jsonb_typeof(calculation_lines) <> 'array'
    or jsonb_array_length(calculation_lines) not between 1 and 500
    or calculation_input ->> 'businessId' <> p_business_id::text
    or p_calculation ->> 'calculationVersion' !~ '^pricing-v[0-9]+$'
    or p_calculation ->> 'inputHash' !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Pricing calculation payload is invalid';
  end if;

  if jsonb_typeof(p_document) <> 'object'
    or char_length(trim(p_document ->> 'customerMessage')) not between 1 and 12000
    or jsonb_typeof(coalesce(p_document -> 'assumptions', '[]'::jsonb)) <> 'array'
    or jsonb_typeof(coalesce(p_document -> 'internalNotes', '[]'::jsonb)) <> 'array'
    or jsonb_typeof(coalesce(p_document -> 'confirmationItems', '[]'::jsonb)) <> 'array' then
    raise exception using errcode = '22023', message = 'Quote document payload is invalid';
  end if;

  for line_value in select value from jsonb_array_elements(calculation_lines)
  loop
    line_index := line_index + 1;
    source_value := line_value -> 'source';

    if source_value ->> 'kind' <> 'price_book_item_version' then
      raise exception using errcode = '22023', message = 'Quote lines require approved price-book versions';
    end if;

    select version.* into expected_version
    from public.price_book_item_versions version
    where version.business_id = p_business_id
      and version.item_id = (source_value ->> 'itemId')::uuid
      and version.version_number = (source_value ->> 'version')::integer;

    if not found
      or line_value ->> 'itemCode' <> expected_version.item_code
      or line_value ->> 'itemName' <> expected_version.item_name
      or line_value ->> 'itemType' <> expected_version.item_type
      or line_value ->> 'unitCode' <> expected_version.unit_code
      or (line_value ->> 'unitCostCentsExGst')::bigint is distinct from expected_version.unit_cost_cents_ex_gst
      or (
        line_value ->> 'pricingMode' = 'fixed_sell'
        and (line_value ->> 'unitSellCentsExGst')::bigint is distinct from expected_version.unit_sell_cents_ex_gst
      ) then
      raise exception using errcode = '22023', message = 'Quote line does not match its approved price-book version';
    end if;

    calculated_subtotal := calculated_subtotal + (line_value ->> 'lineSellCentsExGst')::bigint;
    calculated_gst := calculated_gst + (line_value ->> 'gstCents')::bigint;
  end loop;

  if calculated_subtotal <> (p_calculation ->> 'subtotalCentsExGst')::bigint
    or calculated_gst <> (p_calculation ->> 'gstCents')::bigint
    or calculated_subtotal + calculated_gst <> (p_calculation ->> 'totalCentsIncGst')::bigint then
    raise exception using errcode = '22023', message = 'Quote line totals do not reconcile with the calculation';
  end if;

  insert into public.customers (
    business_id, display_name, email, phone, external_source, external_id
  )
  values (
    p_business_id,
    trim(p_customer ->> 'displayName'),
    nullif(lower(trim(p_customer ->> 'email')), ''),
    nullif(trim(p_customer ->> 'phone'), ''),
    customer_external_source,
    customer_external_id
  )
  on conflict (business_id, external_source, external_id) where external_id is not null
  do update set
    display_name = excluded.display_name,
    email = coalesce(excluded.email, public.customers.email),
    phone = coalesce(excluded.phone, public.customers.phone)
  returning id into target_customer_id;

  insert into public.jobs (
    business_id, customer_id, label, description, external_source, external_id
  )
  values (
    p_business_id,
    target_customer_id,
    trim(p_job ->> 'label'),
    nullif(trim(p_job ->> 'description'), ''),
    job_external_source,
    job_external_id
  )
  on conflict (business_id, external_source, external_id) where external_id is not null
  do update set
    customer_id = excluded.customer_id,
    label = excluded.label,
    description = coalesce(excluded.description, public.jobs.description)
  returning id into target_job_id;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text, 0));

  select quote.id, quote.quote_number, quote.current_version_number + 1
  into target_quote_id, target_quote_number, target_version_number
  from public.quotes quote
  where quote.business_id = p_business_id and quote.job_id = target_job_id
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
      target_quote_id, p_business_id, target_job_id, target_quote_number, 0
    );
  end if;

  insert into public.pricing_calculation_snapshots (
    id,
    business_id,
    engine_version,
    input_hash,
    input_snapshot,
    output_snapshot,
    subtotal_cents_ex_gst,
    gst_cents,
    total_cents_inc_gst,
    deposit_cents_inc_gst,
    cost_status,
    total_cost_cents_ex_gst,
    gross_profit_cents_ex_gst,
    gross_margin_basis_points,
    created_by_user_id
  ) values (
    target_snapshot_id,
    p_business_id,
    p_calculation ->> 'calculationVersion',
    p_calculation ->> 'inputHash',
    calculation_input,
    p_calculation,
    (p_calculation ->> 'subtotalCentsExGst')::bigint,
    (p_calculation ->> 'gstCents')::bigint,
    (p_calculation ->> 'totalCentsIncGst')::bigint,
    (p_calculation ->> 'depositCentsIncGst')::bigint,
    p_calculation ->> 'costStatus',
    (p_calculation ->> 'totalCostCentsExGst')::bigint,
    (p_calculation ->> 'grossProfitCentsExGst')::bigint,
    (p_calculation ->> 'grossMarginBasisPoints')::integer,
    actor_user_id
  );

  insert into public.quote_versions (
    id,
    business_id,
    quote_id,
    version_number,
    pricing_calculation_snapshot_id,
    customer_message,
    assumptions,
    internal_notes,
    confirmation_items,
    payment_terms_snapshot,
    valid_until,
    created_by_user_id
  ) values (
    target_version_id,
    p_business_id,
    target_quote_id,
    target_version_number,
    target_snapshot_id,
    trim(p_document ->> 'customerMessage'),
    coalesce(p_document -> 'assumptions', '[]'::jsonb),
    coalesce(p_document -> 'internalNotes', '[]'::jsonb),
    coalesce(p_document -> 'confirmationItems', '[]'::jsonb),
    nullif(trim(p_document ->> 'paymentTerms'), ''),
    nullif(p_document ->> 'validUntil', '')::date,
    actor_user_id
  );

  line_index := 0;
  for line_value in select value from jsonb_array_elements(calculation_lines)
  loop
    line_index := line_index + 1;
    source_value := line_value -> 'source';

    insert into public.quote_version_lines (
      business_id,
      quote_version_id,
      line_number,
      price_book_item_id,
      price_book_version_number,
      item_code,
      item_name,
      item_type,
      unit_code,
      quantity,
      pricing_mode,
      unit_cost_cents_ex_gst,
      unit_sell_cents_ex_gst,
      waste_basis_points,
      markup_basis_points,
      line_cost_cents_ex_gst,
      line_sell_cents_ex_gst,
      gst_cents,
      line_total_cents_inc_gst,
      gst_applicable
    ) values (
      p_business_id,
      target_version_id,
      line_index,
      (source_value ->> 'itemId')::uuid,
      (source_value ->> 'version')::integer,
      line_value ->> 'itemCode',
      line_value ->> 'itemName',
      line_value ->> 'itemType',
      line_value ->> 'unitCode',
      (line_value ->> 'quantity')::numeric,
      line_value ->> 'pricingMode',
      (line_value ->> 'unitCostCentsExGst')::bigint,
      (line_value ->> 'unitSellCentsExGst')::bigint,
      (line_value ->> 'wasteBasisPoints')::integer,
      (line_value ->> 'markupBasisPoints')::integer,
      (line_value ->> 'lineCostCentsExGst')::bigint,
      (line_value ->> 'lineSellCentsExGst')::bigint,
      (line_value ->> 'gstCents')::bigint,
      (line_value ->> 'lineTotalCentsIncGst')::bigint,
      (line_value ->> 'gstApplicable')::boolean
    );
  end loop;

  update public.quotes
  set current_version_number = target_version_number, status = 'draft'
  where id = target_quote_id and business_id = p_business_id;

  update public.jobs
  set status = 'quoted'
  where id = target_job_id and business_id = p_business_id;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id,
    actor_user_id,
    'quote.version_created',
    'quote',
    target_quote_id::text,
    jsonb_build_object(
      'quote_number', target_quote_number,
      'version_number', target_version_number,
      'quote_version_id', target_version_id,
      'pricing_snapshot_id', target_snapshot_id,
      'pricing_input_hash', p_calculation ->> 'inputHash'
    )
  );

  return jsonb_build_object(
    'customerId', target_customer_id,
    'jobId', target_job_id,
    'quoteId', target_quote_id,
    'quoteNumber', target_quote_number,
    'versionId', target_version_id,
    'versionNumber', target_version_number,
    'pricingSnapshotId', target_snapshot_id
  );
end;
$$;

create or replace function public.accept_quote_version(
  p_business_id uuid,
  p_quote_id uuid,
  p_quote_version_id uuid,
  p_accepted_by_name text,
  p_accepted_by_email text default null,
  p_acceptance_method text default 'written'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_acceptance_id uuid := gen_random_uuid();
  target_version_number integer;
  target_current_version integer;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Quote access is required';
  end if;

  select version.version_number, quote.current_version_number
  into target_version_number, target_current_version
  from public.quote_versions version
  join public.quotes quote
    on quote.business_id = version.business_id and quote.id = version.quote_id
  where version.business_id = p_business_id
    and version.quote_id = p_quote_id
    and version.id = p_quote_version_id
  for update of quote;

  if not found then
    raise exception using errcode = '42501', message = 'Quote version is unavailable';
  end if;

  if target_version_number <> target_current_version then
    raise exception using errcode = '55000', message = 'Only the current quote version can be accepted';
  end if;

  insert into public.quote_acceptances (
    id,
    business_id,
    quote_id,
    quote_version_id,
    accepted_by_name,
    accepted_by_email,
    acceptance_method,
    recorded_by_user_id
  ) values (
    target_acceptance_id,
    p_business_id,
    p_quote_id,
    p_quote_version_id,
    trim(p_accepted_by_name),
    nullif(lower(trim(p_accepted_by_email)), ''),
    p_acceptance_method,
    caller_id
  );

  update public.quotes
  set status = 'accepted', accepted_at = now()
  where id = p_quote_id and business_id = p_business_id;

  update public.jobs
  set status = 'accepted'
  where business_id = p_business_id
    and id = (select quote.job_id from public.quotes quote where quote.id = p_quote_id);

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id,
    caller_id,
    'quote.accepted',
    'quote',
    p_quote_id::text,
    jsonb_build_object(
      'quote_version_id', p_quote_version_id,
      'acceptance_id', target_acceptance_id,
      'acceptance_method', p_acceptance_method
    )
  );

  return target_acceptance_id;
end;
$$;

revoke all on function private.prevent_quote_document_mutation()
  from public, anon, authenticated;
revoke all on function public.get_business_quote_context(uuid)
  from public, anon, authenticated;
revoke all on function public.persist_quote_draft(uuid, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.accept_quote_version(uuid, uuid, uuid, text, text, text)
  from public, anon;

grant execute on function public.get_business_quote_context(uuid) to service_role;
grant execute on function public.persist_quote_draft(uuid, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.accept_quote_version(uuid, uuid, uuid, text, text, text)
  to authenticated;
