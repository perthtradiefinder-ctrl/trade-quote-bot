-- Stage 5: tenant-scoped, versioned price-book data.
-- This stores approved inputs only; no pricing formulas are implemented here.

create table public.price_book_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 100),
  description text check (description is null or char_length(trim(description)) between 2 and 1000),
  sort_order integer not null default 0 check (sort_order between 0 and 10000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);

create unique index price_book_categories_business_name_uidx
  on public.price_book_categories (business_id, lower(name));

create index price_book_categories_business_sort_idx
  on public.price_book_categories (business_id, sort_order, id);

create table public.price_book_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid,
  item_code text not null check (item_code ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
  item_name text not null check (char_length(trim(item_name)) between 2 and 160),
  description text check (description is null or char_length(trim(description)) between 2 and 2000),
  item_type text not null check (
    item_type in ('material', 'labour', 'equipment', 'subcontractor', 'disposal', 'fee')
  ),
  unit_code text not null check (
    unit_code in ('each', 'm', 'm2', 'm3', 'kg', 'tonne', 'hour', 'day', 'fixed')
  ),
  unit_cost_cents_ex_gst bigint not null check (unit_cost_cents_ex_gst >= 0),
  unit_sell_cents_ex_gst bigint check (unit_sell_cents_ex_gst is null or unit_sell_cents_ex_gst >= 0),
  gst_applicable boolean not null default true,
  default_waste_basis_points integer not null default 0 check (
    default_waste_basis_points between 0 and 10000
  ),
  supplier_name text check (supplier_name is null or char_length(trim(supplier_name)) between 2 and 160),
  supplier_sku text check (supplier_sku is null or char_length(trim(supplier_sku)) between 1 and 100),
  is_active boolean not null default true,
  current_version integer not null default 1 check (current_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, category_id)
    references public.price_book_categories(business_id, id)
    on delete restrict
);

create unique index price_book_items_business_code_uidx
  on public.price_book_items (business_id, lower(item_code));

create index price_book_items_business_active_type_idx
  on public.price_book_items (business_id, is_active, item_type, id);

create table public.price_book_item_versions (
  business_id uuid not null,
  item_id uuid not null,
  version_number integer not null check (version_number > 0),
  category_id uuid,
  category_name text,
  item_code text not null,
  item_name text not null,
  description text,
  item_type text not null,
  unit_code text not null,
  unit_cost_cents_ex_gst bigint not null,
  unit_sell_cents_ex_gst bigint,
  gst_applicable boolean not null,
  default_waste_basis_points integer not null,
  supplier_name text,
  supplier_sku text,
  is_active boolean not null,
  changed_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (item_id, version_number),
  foreign key (business_id, item_id)
    references public.price_book_items(business_id, id)
    on delete restrict
);

create index price_book_item_versions_business_item_idx
  on public.price_book_item_versions (business_id, item_id, version_number desc);

create trigger price_book_categories_set_updated_at
before update on public.price_book_categories
for each row execute function private.set_updated_at();

create trigger price_book_items_set_updated_at
before update on public.price_book_items
for each row execute function private.set_updated_at();

alter table public.price_book_categories enable row level security;
alter table public.price_book_categories force row level security;
alter table public.price_book_items enable row level security;
alter table public.price_book_items force row level security;
alter table public.price_book_item_versions enable row level security;
alter table public.price_book_item_versions force row level security;

create policy price_book_categories_select_member
on public.price_book_categories
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy price_book_items_select_member
on public.price_book_items
for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy price_book_item_versions_select_member
on public.price_book_item_versions
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.price_book_categories from anon, authenticated;
revoke all on table public.price_book_items from anon, authenticated;
revoke all on table public.price_book_item_versions from anon, authenticated;

grant select on table public.price_book_categories to authenticated;
grant select on table public.price_book_items to authenticated;
grant select on table public.price_book_item_versions to authenticated;

create or replace function public.upsert_price_book_category(
  p_business_id uuid,
  p_category_id uuid default null,
  p_name text default null,
  p_description text default null,
  p_sort_order integer default 0,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_category_id uuid := coalesce(p_category_id, gen_random_uuid());
  clean_name text := trim(p_name);
  category_exists boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.can_manage_business(p_business_id) then
    raise exception using errcode = '42501', message = 'Business manager access is required';
  end if;

  if clean_name is null or char_length(clean_name) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'Category name must be between 2 and 100 characters';
  end if;

  if p_sort_order not between 0 and 10000 then
    raise exception using errcode = '22023', message = 'Category sort order is invalid';
  end if;

  if p_category_id is null then
    category_exists := false;

    insert into public.price_book_categories (
      id, business_id, name, description, sort_order, is_active
    )
    values (
      target_category_id,
      p_business_id,
      clean_name,
      nullif(trim(p_description), ''),
      p_sort_order,
      p_is_active
    );
  else
    select exists (
      select 1
      from public.price_book_categories category
      where category.id = p_category_id
        and category.business_id = p_business_id
    ) into category_exists;

    if not category_exists then
      raise exception using errcode = '42501', message = 'Category is unavailable';
    end if;

    update public.price_book_categories
    set
      name = clean_name,
      description = nullif(trim(p_description), ''),
      sort_order = p_sort_order,
      is_active = p_is_active
    where id = target_category_id
      and business_id = p_business_id;
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  )
  values (
    p_business_id,
    caller_id,
    case when category_exists then 'price_book_category.updated' else 'price_book_category.created' end,
    'price_book_category',
    target_category_id::text,
    jsonb_build_object('name', clean_name, 'is_active', p_is_active)
  );

  return target_category_id;
end;
$$;

create or replace function public.upsert_price_book_item(
  p_business_id uuid,
  p_item_code text,
  p_item_name text,
  p_item_type text,
  p_unit_code text,
  p_unit_cost_cents_ex_gst bigint,
  p_unit_sell_cents_ex_gst bigint default null,
  p_item_id uuid default null,
  p_category_id uuid default null,
  p_description text default null,
  p_gst_applicable boolean default true,
  p_default_waste_basis_points integer default 0,
  p_supplier_name text default null,
  p_supplier_sku text default null,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_item_id uuid := coalesce(p_item_id, gen_random_uuid());
  clean_code text := upper(trim(p_item_code));
  clean_name text := trim(p_item_name);
  clean_item_type text := lower(trim(p_item_type));
  clean_unit_code text := lower(trim(p_unit_code));
  selected_category_name text;
  previous_version integer;
  next_version integer;
  item_exists boolean := false;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.can_manage_business(p_business_id) then
    raise exception using errcode = '42501', message = 'Business manager access is required';
  end if;

  if clean_code is null or clean_code !~ '^[A-Z0-9][A-Z0-9._-]{0,39}$' then
    raise exception using errcode = '22023', message = 'Item code is invalid';
  end if;

  if clean_name is null or char_length(clean_name) not between 2 and 160 then
    raise exception using errcode = '22023', message = 'Item name must be between 2 and 160 characters';
  end if;

  if clean_item_type not in ('material', 'labour', 'equipment', 'subcontractor', 'disposal', 'fee') then
    raise exception using errcode = '22023', message = 'Item type is invalid';
  end if;

  if clean_unit_code not in ('each', 'm', 'm2', 'm3', 'kg', 'tonne', 'hour', 'day', 'fixed') then
    raise exception using errcode = '22023', message = 'Unit code is invalid';
  end if;

  if p_unit_cost_cents_ex_gst < 0
    or (p_unit_sell_cents_ex_gst is not null and p_unit_sell_cents_ex_gst < 0) then
    raise exception using errcode = '22023', message = 'Price-book rates cannot be negative';
  end if;

  if p_default_waste_basis_points not between 0 and 10000 then
    raise exception using errcode = '22023', message = 'Default waste basis points are invalid';
  end if;

  if p_category_id is not null then
    select category.name
    into selected_category_name
    from public.price_book_categories category
    where category.id = p_category_id
      and category.business_id = p_business_id
      and (category.is_active or not p_is_active);

    if not found then
      raise exception using errcode = '22023', message = 'Category is unavailable';
    end if;
  end if;

  if p_item_id is null then
    next_version := 1;

    insert into public.price_book_items (
      id,
      business_id,
      category_id,
      item_code,
      item_name,
      description,
      item_type,
      unit_code,
      unit_cost_cents_ex_gst,
      unit_sell_cents_ex_gst,
      gst_applicable,
      default_waste_basis_points,
      supplier_name,
      supplier_sku,
      is_active,
      current_version
    )
    values (
      target_item_id,
      p_business_id,
      p_category_id,
      clean_code,
      clean_name,
      nullif(trim(p_description), ''),
      clean_item_type,
      clean_unit_code,
      p_unit_cost_cents_ex_gst,
      p_unit_sell_cents_ex_gst,
      p_gst_applicable,
      p_default_waste_basis_points,
      nullif(trim(p_supplier_name), ''),
      nullif(trim(p_supplier_sku), ''),
      p_is_active,
      next_version
    );
  else
    select item.current_version
    into previous_version
    from public.price_book_items item
    where item.id = p_item_id
      and item.business_id = p_business_id
    for update;

    if not found then
      raise exception using errcode = '42501', message = 'Price-book item is unavailable';
    end if;

    item_exists := true;
    next_version := previous_version + 1;

    update public.price_book_items
    set
      category_id = p_category_id,
      item_code = clean_code,
      item_name = clean_name,
      description = nullif(trim(p_description), ''),
      item_type = clean_item_type,
      unit_code = clean_unit_code,
      unit_cost_cents_ex_gst = p_unit_cost_cents_ex_gst,
      unit_sell_cents_ex_gst = p_unit_sell_cents_ex_gst,
      gst_applicable = p_gst_applicable,
      default_waste_basis_points = p_default_waste_basis_points,
      supplier_name = nullif(trim(p_supplier_name), ''),
      supplier_sku = nullif(trim(p_supplier_sku), ''),
      is_active = p_is_active,
      current_version = next_version
    where id = target_item_id
      and business_id = p_business_id;
  end if;

  insert into public.price_book_item_versions (
    business_id,
    item_id,
    version_number,
    category_id,
    category_name,
    item_code,
    item_name,
    description,
    item_type,
    unit_code,
    unit_cost_cents_ex_gst,
    unit_sell_cents_ex_gst,
    gst_applicable,
    default_waste_basis_points,
    supplier_name,
    supplier_sku,
    is_active,
    changed_by_user_id
  )
  values (
    p_business_id,
    target_item_id,
    next_version,
    p_category_id,
    selected_category_name,
    clean_code,
    clean_name,
    nullif(trim(p_description), ''),
    clean_item_type,
    clean_unit_code,
    p_unit_cost_cents_ex_gst,
    p_unit_sell_cents_ex_gst,
    p_gst_applicable,
    p_default_waste_basis_points,
    nullif(trim(p_supplier_name), ''),
    nullif(trim(p_supplier_sku), ''),
    p_is_active,
    caller_id
  );

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  )
  values (
    p_business_id,
    caller_id,
    case when item_exists then 'price_book_item.updated' else 'price_book_item.created' end,
    'price_book_item',
    target_item_id::text,
    jsonb_build_object(
      'version', next_version,
      'item_code', clean_code,
      'unit_code', clean_unit_code,
      'is_active', p_is_active
    )
  );

  return target_item_id;
end;
$$;

revoke all on function public.upsert_price_book_category(
  uuid, uuid, text, text, integer, boolean
) from public, anon;

revoke all on function public.upsert_price_book_item(
  uuid, text, text, text, text, bigint, bigint, uuid, uuid, text,
  boolean, integer, text, text, boolean
) from public, anon;

grant execute on function public.upsert_price_book_category(
  uuid, uuid, text, text, integer, boolean
) to authenticated;

grant execute on function public.upsert_price_book_item(
  uuid, text, text, text, text, bigint, bigint, uuid, uuid, text,
  boolean, integer, text, text, boolean
) to authenticated;
