-- Business-controlled deterministic matching aliases for approved price-book items.
-- Aliases identify an approved item only; they never provide prices, quantities or financial values.

alter table public.price_book_items
  add column if not exists match_aliases text[] not null default '{}'::text[];

alter table public.price_book_items
  drop constraint if exists price_book_items_match_aliases_count_check;

alter table public.price_book_items
  add constraint price_book_items_match_aliases_count_check
  check (cardinality(match_aliases) <= 50);

create or replace function public.upsert_price_book_item_v2(
  p_business_id uuid,
  p_item_code text,
  p_item_name text,
  p_item_type text,
  p_unit_code text,
  p_unit_cost_cents_ex_gst bigint,
  p_match_aliases text[],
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
as $function$
declare
  target_item_id uuid;
  normalized_aliases text[];
begin
  select coalesce(array_agg(alias_value order by alias_value), '{}'::text[])
  into normalized_aliases
  from (
    select distinct lower(trim(raw_alias)) as alias_value
    from unnest(coalesce(p_match_aliases, '{}'::text[])) raw_alias
    where char_length(trim(raw_alias)) between 2 and 80
  ) aliases;

  if cardinality(normalized_aliases) > 50 then
    raise exception using errcode = '22023', message = 'No more than 50 matching aliases are allowed';
  end if;

  target_item_id := public.upsert_price_book_item(
    p_business_id => p_business_id,
    p_item_code => p_item_code,
    p_item_name => p_item_name,
    p_item_type => p_item_type,
    p_unit_code => p_unit_code,
    p_unit_cost_cents_ex_gst => p_unit_cost_cents_ex_gst,
    p_unit_sell_cents_ex_gst => p_unit_sell_cents_ex_gst,
    p_item_id => p_item_id,
    p_category_id => p_category_id,
    p_description => p_description,
    p_gst_applicable => p_gst_applicable,
    p_default_waste_basis_points => p_default_waste_basis_points,
    p_supplier_name => p_supplier_name,
    p_supplier_sku => p_supplier_sku,
    p_is_active => p_is_active
  );

  update public.price_book_items
  set match_aliases = normalized_aliases
  where id = target_item_id
    and business_id = p_business_id;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  )
  values (
    p_business_id,
    auth.uid(),
    'price_book_item.match_aliases.updated',
    'price_book_item',
    target_item_id::text,
    jsonb_build_object('match_aliases', normalized_aliases)
  );

  return target_item_id;
end;
$function$;

revoke all on function public.upsert_price_book_item_v2(uuid, text, text, text, text, bigint, text[], bigint, uuid, uuid, text, boolean, integer, text, text, boolean) from public, anon;
grant execute on function public.upsert_price_book_item_v2(uuid, text, text, text, text, bigint, text[], bigint, uuid, uuid, text, boolean, integer, text, text, boolean) to authenticated, service_role;

-- Initial aliases for existing standard paving items. These are matching metadata only.
update public.price_book_items
set match_aliases = array['brick sand', 'brickie sand', 'brickies sand', 'bedding sand', 'paving sand', 'sand bedding']::text[]
where lower(item_name) = 'brickies sand for paving bedding'
  and cardinality(match_aliases) = 0;

update public.price_book_items
set match_aliases = array['cracker dust', 'crackerdust', 'crusher dust', 'blue metal dust']::text[]
where lower(item_name) = 'crackerdust'
  and cardinality(match_aliases) = 0;

update public.price_book_items
set match_aliases = array['nuovo', 'nuovo pave', 'nuovo paver', 'atlas nuovo']::text[]
where lower(item_name) = 'atlas nuovo pave 190x190x60mm'
  and cardinality(match_aliases) = 0;
