-- QuickQuote quantity defaults: store physical ordering assumptions once per business.
-- Existing businesses receive visible starter defaults that can be changed in Settings.

alter table public.business_pricing_settings
  add column if not exists base_order_factor_basis_points integer not null default 12000
    check (base_order_factor_basis_points between 10000 and 50000),
  add column if not exists base_loose_density_t_per_m3 numeric(8,4) not null default 1.8000
    check (base_loose_density_t_per_m3 > 0 and base_loose_density_t_per_m3 <= 10),
  add column if not exists bedding_order_factor_basis_points integer not null default 11000
    check (bedding_order_factor_basis_points between 10000 and 50000);

create or replace function public.upsert_business_pricing_settings_v2(
  p_business_id uuid,
  p_default_markup_basis_points integer,
  p_material_deposit_basis_points integer,
  p_base_order_factor_basis_points integer,
  p_base_loose_density_t_per_m3 numeric,
  p_bedding_order_factor_basis_points integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  settings_exist boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.can_manage_business(p_business_id) then
    raise exception using errcode = '42501', message = 'Business manager access is required';
  end if;

  if p_default_markup_basis_points not between 0 and 100000 then
    raise exception using errcode = '22023', message = 'Default markup basis points are invalid';
  end if;

  if p_material_deposit_basis_points not between 0 and 10000 then
    raise exception using errcode = '22023', message = 'Material deposit basis points are invalid';
  end if;

  if p_base_order_factor_basis_points not between 10000 and 50000 then
    raise exception using errcode = '22023', message = 'Base order factor is invalid';
  end if;

  if p_base_loose_density_t_per_m3 <= 0 or p_base_loose_density_t_per_m3 > 10 then
    raise exception using errcode = '22023', message = 'Base loose density is invalid';
  end if;

  if p_bedding_order_factor_basis_points not between 10000 and 50000 then
    raise exception using errcode = '22023', message = 'Bedding order factor is invalid';
  end if;

  select exists (
    select 1
    from public.business_pricing_settings settings
    where settings.business_id = p_business_id
  ) into settings_exist;

  insert into public.business_pricing_settings (
    business_id,
    default_markup_basis_points,
    material_deposit_basis_points,
    base_order_factor_basis_points,
    base_loose_density_t_per_m3,
    bedding_order_factor_basis_points
  )
  values (
    p_business_id,
    p_default_markup_basis_points,
    p_material_deposit_basis_points,
    p_base_order_factor_basis_points,
    p_base_loose_density_t_per_m3,
    p_bedding_order_factor_basis_points
  )
  on conflict (business_id) do update set
    default_markup_basis_points = excluded.default_markup_basis_points,
    material_deposit_basis_points = excluded.material_deposit_basis_points,
    base_order_factor_basis_points = excluded.base_order_factor_basis_points,
    base_loose_density_t_per_m3 = excluded.base_loose_density_t_per_m3,
    bedding_order_factor_basis_points = excluded.bedding_order_factor_basis_points;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  )
  values (
    p_business_id,
    caller_id,
    case when settings_exist then 'business_pricing_settings.updated' else 'business_pricing_settings.created' end,
    'business_pricing_settings',
    p_business_id::text,
    jsonb_build_object(
      'default_markup_basis_points', p_default_markup_basis_points,
      'material_deposit_basis_points', p_material_deposit_basis_points,
      'base_order_factor_basis_points', p_base_order_factor_basis_points,
      'base_loose_density_t_per_m3', p_base_loose_density_t_per_m3,
      'bedding_order_factor_basis_points', p_bedding_order_factor_basis_points
    )
  );

  return p_business_id;
end;
$$;

revoke all on function public.upsert_business_pricing_settings_v2(uuid, integer, integer, integer, numeric, integer)
  from public, anon;
grant execute on function public.upsert_business_pricing_settings_v2(uuid, integer, integer, integer, numeric, integer)
  to authenticated;
