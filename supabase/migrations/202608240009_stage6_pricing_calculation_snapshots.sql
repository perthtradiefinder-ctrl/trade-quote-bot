-- Stage 6: append-only snapshots produced by the deterministic pricing engine.

create table public.pricing_calculation_snapshots (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  engine_version text not null check (engine_version ~ '^pricing-v[0-9]+$'),
  input_hash text not null check (input_hash ~ '^[0-9a-f]{64}$'),
  input_snapshot jsonb not null check (jsonb_typeof(input_snapshot) = 'object'),
  output_snapshot jsonb not null check (jsonb_typeof(output_snapshot) = 'object'),
  subtotal_cents_ex_gst bigint not null check (subtotal_cents_ex_gst >= 0),
  gst_cents bigint not null check (gst_cents >= 0),
  total_cents_inc_gst bigint not null check (total_cents_inc_gst >= 0),
  deposit_cents_inc_gst bigint not null default 0 check (
    deposit_cents_inc_gst >= 0 and deposit_cents_inc_gst <= total_cents_inc_gst
  ),
  cost_status text not null check (cost_status in ('complete', 'incomplete')),
  total_cost_cents_ex_gst bigint,
  gross_profit_cents_ex_gst bigint,
  gross_margin_basis_points integer,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  check (total_cents_inc_gst = subtotal_cents_ex_gst + gst_cents),
  check (
    (
      cost_status = 'complete'
      and total_cost_cents_ex_gst is not null
      and total_cost_cents_ex_gst >= 0
      and gross_profit_cents_ex_gst is not null
      and gross_profit_cents_ex_gst = subtotal_cents_ex_gst - total_cost_cents_ex_gst
    )
    or
    (
      cost_status = 'incomplete'
      and total_cost_cents_ex_gst is null
      and gross_profit_cents_ex_gst is null
      and gross_margin_basis_points is null
    )
  )
);

create index pricing_calculation_snapshots_business_created_idx
  on public.pricing_calculation_snapshots (business_id, created_at desc, id);

create or replace function private.prevent_pricing_snapshot_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '55000',
    message = 'Pricing calculation snapshots are immutable';
end;
$$;

create trigger pricing_calculation_snapshots_immutable
before update or delete on public.pricing_calculation_snapshots
for each row execute function private.prevent_pricing_snapshot_mutation();

alter table public.pricing_calculation_snapshots enable row level security;
alter table public.pricing_calculation_snapshots force row level security;

create policy pricing_calculation_snapshots_select_member
on public.pricing_calculation_snapshots
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.pricing_calculation_snapshots from public, anon, authenticated, service_role;
grant select on table public.pricing_calculation_snapshots to authenticated;
grant select, insert on table public.pricing_calculation_snapshots to service_role;

revoke all on function private.prevent_pricing_snapshot_mutation() from public, anon, authenticated;
