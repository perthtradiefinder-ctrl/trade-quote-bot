create table if not exists public.material_purchase_rules (
  business_id uuid not null,
  item_id uuid not null,
  price_book_version_number integer not null,
  rule_type text not null check (rule_type in ('full_pack')),
  measured_unit_code text not null check (measured_unit_code in ('m2')),
  units_per_pack numeric(12,5) not null check (units_per_pack > 0),
  units_per_measured_unit numeric(12,5) not null check (units_per_measured_unit > 0),
  waste_basis_points integer not null default 0 check (waste_basis_points between 0 and 10000),
  supplier_pack_price_cents_inc_gst bigint null check (supplier_pack_price_cents_inc_gst is null or supplier_pack_price_cents_inc_gst >= 0),
  created_at timestamptz not null default now(),
  primary key (business_id, item_id, price_book_version_number),
  foreign key (business_id, item_id, price_book_version_number)
    references public.price_book_item_versions (business_id, item_id, version_number)
    on delete restrict
);

alter table public.material_purchase_rules enable row level security;

revoke all on public.material_purchase_rules from public, anon;
grant select on public.material_purchase_rules to authenticated;

drop policy if exists material_purchase_rules_select_business_member on public.material_purchase_rules;
create policy material_purchase_rules_select_business_member
on public.material_purchase_rules
for select
to authenticated
using (
  exists (
    select 1
    from public.business_members member
    where member.business_id = material_purchase_rules.business_id
      and member.user_id = auth.uid()
      and member.status = 'active'
  )
);

comment on table public.material_purchase_rules is
'Deterministic purchasing rules attached to immutable price-book versions. Rules affect purchase quantity only; pricing rates remain sourced from the approved price-book version.';
