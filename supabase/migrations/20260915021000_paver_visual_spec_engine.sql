-- MakQuote V1 Paver Visual Specification Engine.
-- Visual-only product metadata linked to approved Price Book items.
-- No commercial quantity, rate, markup, GST or quote-total logic is introduced here.

create table public.product_visual_specs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  price_book_item_id uuid not null references public.price_book_items(id) on delete cascade,
  supplier_name text,
  product_name text not null,
  module_width_mm integer not null check (module_width_mm between 40 and 2000),
  module_height_mm integer not null check (module_height_mm between 40 and 2000),
  thickness_mm integer check (thickness_mm is null or thickness_mm between 20 and 200),
  shape text not null check (shape in ('square','rectangle','large_format','cobble','other')),
  main_colours text[] not null default '{}'::text[],
  border_colours text[] not null default '{}'::text[],
  patterns text[] not null default '{}'::text[],
  border_capable boolean not null default true,
  reference_source_url text,
  reference_notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, price_book_item_id),
  foreign key (business_id, price_book_item_id)
    references public.price_book_items(business_id, id) on delete cascade,
  check (cardinality(main_colours) <= 30),
  check (cardinality(border_colours) <= 30),
  check (cardinality(patterns) <= 20)
);

create index product_visual_specs_business_active_idx
  on public.product_visual_specs (business_id, is_active, product_name);

alter table public.product_visual_specs enable row level security;
alter table public.product_visual_specs force row level security;

create policy product_visual_specs_select_member
on public.product_visual_specs for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy product_visual_specs_insert_manager
on public.product_visual_specs for insert to authenticated
with check ((select private.can_manage_business(business_id)));

create policy product_visual_specs_update_manager
on public.product_visual_specs for update to authenticated
using ((select private.can_manage_business(business_id)))
with check ((select private.can_manage_business(business_id)));

revoke all on table public.product_visual_specs from public, anon, authenticated, service_role;
grant select, insert, update on table public.product_visual_specs to authenticated;
grant select, insert, update, delete on table public.product_visual_specs to service_role;

-- Pilot records are resolved from stable Price Book item codes, never generated UUID guesses.
insert into public.product_visual_specs (
  business_id, price_book_item_id, supplier_name, product_name,
  module_width_mm, module_height_mm, thickness_mm, shape,
  main_colours, border_colours, patterns, border_capable,
  reference_source_url, reference_notes
)
select
  item.business_id, item.id, coalesce(item.supplier_name, 'Atlas Paving'), 'Atlas Nuovo Pave',
  190, 190, 60, 'square',
  array['Charcoal','Limestone']::text[],
  array['Charcoal','Limestone']::text[],
  array['Straight / stack bond','Stretcher bond']::text[],
  true,
  'https://atlaspaving.au/retail-pricelist/',
  'Pilot visual specification linked to approved Price Book item PAV-001. Reference source is catalogue metadata only; commercial pricing remains governed by the Price Book.'
from public.price_book_items item
where item.item_code = 'PAV-001' and item.is_active
on conflict (business_id, price_book_item_id) do nothing;

insert into public.product_visual_specs (
  business_id, price_book_item_id, supplier_name, product_name,
  module_width_mm, module_height_mm, thickness_mm, shape,
  main_colours, border_colours, patterns, border_capable,
  reference_notes
)
select
  item.business_id, item.id, coalesce(item.supplier_name, 'Midland Brick'), 'Midland Brick Flagstone 60',
  330, 165, 60, 'rectangle',
  array['Charcoal']::text[],
  array['Charcoal']::text[],
  array['Stretcher bond','Straight / stack bond']::text[],
  true,
  'Pilot visual specification linked to approved Price Book item PAV-MID-FLAG60-CHAR-01.'
from public.price_book_items item
where item.item_code = 'PAV-MID-FLAG60-CHAR-01' and item.is_active
on conflict (business_id, price_book_item_id) do nothing;
