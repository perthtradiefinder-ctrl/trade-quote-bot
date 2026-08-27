alter table public.business_pricing_settings
  add column if not exists default_paver_waste_basis_points integer not null default 500,
  add column if not exists edging_sand_shovels_per_10m numeric(10,4) not null default 16,
  add column if not exists edging_shovel_litres numeric(10,4) not null default 6,
  add column if not exists edging_cement_bags_per_10m numeric(10,4) not null default 1,
  add column if not exists edging_cement_bag_kg numeric(10,4) not null default 20;

alter table public.business_pricing_settings
  drop constraint if exists business_pricing_settings_default_paver_waste_check,
  add constraint business_pricing_settings_default_paver_waste_check check (default_paver_waste_basis_points between 0 and 10000),
  drop constraint if exists business_pricing_settings_edging_sand_shovels_check,
  add constraint business_pricing_settings_edging_sand_shovels_check check (edging_sand_shovels_per_10m > 0 and edging_sand_shovels_per_10m <= 1000),
  drop constraint if exists business_pricing_settings_edging_shovel_litres_check,
  add constraint business_pricing_settings_edging_shovel_litres_check check (edging_shovel_litres > 0 and edging_shovel_litres <= 100),
  drop constraint if exists business_pricing_settings_edging_cement_bags_check,
  add constraint business_pricing_settings_edging_cement_bags_check check (edging_cement_bags_per_10m > 0 and edging_cement_bags_per_10m <= 100),
  drop constraint if exists business_pricing_settings_edging_cement_bag_kg_check,
  add constraint business_pricing_settings_edging_cement_bag_kg_check check (edging_cement_bag_kg > 0 and edging_cement_bag_kg <= 100);

create or replace function public.upsert_business_pricing_settings_v3(
  p_business_id uuid,
  p_default_markup_basis_points integer,
  p_material_deposit_basis_points integer,
  p_base_order_factor_basis_points integer,
  p_base_loose_density_t_per_m3 numeric,
  p_bedding_order_factor_basis_points integer,
  p_default_paver_waste_basis_points integer,
  p_edging_sand_shovels_per_10m numeric,
  p_edging_shovel_litres numeric,
  p_edging_cement_bags_per_10m numeric,
  p_edging_cement_bag_kg numeric
) returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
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
  if p_default_paver_waste_basis_points not between 0 and 10000 then
    raise exception using errcode = '22023', message = 'Default paver waste is invalid';
  end if;
  if p_edging_sand_shovels_per_10m <= 0 or p_edging_sand_shovels_per_10m > 1000 then
    raise exception using errcode = '22023', message = 'Edging sand shovels per 10m is invalid';
  end if;
  if p_edging_shovel_litres <= 0 or p_edging_shovel_litres > 100 then
    raise exception using errcode = '22023', message = 'Edging shovel litres is invalid';
  end if;
  if p_edging_cement_bags_per_10m <= 0 or p_edging_cement_bags_per_10m > 100 then
    raise exception using errcode = '22023', message = 'Edging cement bags per 10m is invalid';
  end if;
  if p_edging_cement_bag_kg <= 0 or p_edging_cement_bag_kg > 100 then
    raise exception using errcode = '22023', message = 'Edging cement bag kg is invalid';
  end if;

  select exists(select 1 from public.business_pricing_settings s where s.business_id = p_business_id) into settings_exist;

  insert into public.business_pricing_settings (
    business_id, default_markup_basis_points, material_deposit_basis_points,
    base_order_factor_basis_points, base_loose_density_t_per_m3, bedding_order_factor_basis_points,
    default_paver_waste_basis_points, edging_sand_shovels_per_10m, edging_shovel_litres,
    edging_cement_bags_per_10m, edging_cement_bag_kg
  ) values (
    p_business_id, p_default_markup_basis_points, p_material_deposit_basis_points,
    p_base_order_factor_basis_points, p_base_loose_density_t_per_m3, p_bedding_order_factor_basis_points,
    p_default_paver_waste_basis_points, p_edging_sand_shovels_per_10m, p_edging_shovel_litres,
    p_edging_cement_bags_per_10m, p_edging_cement_bag_kg
  ) on conflict (business_id) do update set
    default_markup_basis_points = excluded.default_markup_basis_points,
    material_deposit_basis_points = excluded.material_deposit_basis_points,
    base_order_factor_basis_points = excluded.base_order_factor_basis_points,
    base_loose_density_t_per_m3 = excluded.base_loose_density_t_per_m3,
    bedding_order_factor_basis_points = excluded.bedding_order_factor_basis_points,
    default_paver_waste_basis_points = excluded.default_paver_waste_basis_points,
    edging_sand_shovels_per_10m = excluded.edging_sand_shovels_per_10m,
    edging_shovel_litres = excluded.edging_shovel_litres,
    edging_cement_bags_per_10m = excluded.edging_cement_bags_per_10m,
    edging_cement_bag_kg = excluded.edging_cement_bag_kg;

  insert into public.business_audit_events (business_id, actor_user_id, action, entity_type, entity_id, event_data)
  values (
    p_business_id, caller_id,
    case when settings_exist then 'business_pricing_settings.updated' else 'business_pricing_settings.created' end,
    'business_pricing_settings', p_business_id::text,
    jsonb_build_object(
      'default_markup_basis_points', p_default_markup_basis_points,
      'material_deposit_basis_points', p_material_deposit_basis_points,
      'base_order_factor_basis_points', p_base_order_factor_basis_points,
      'base_loose_density_t_per_m3', p_base_loose_density_t_per_m3,
      'bedding_order_factor_basis_points', p_bedding_order_factor_basis_points,
      'default_paver_waste_basis_points', p_default_paver_waste_basis_points,
      'edging_sand_shovels_per_10m', p_edging_sand_shovels_per_10m,
      'edging_shovel_litres', p_edging_shovel_litres,
      'edging_cement_bags_per_10m', p_edging_cement_bags_per_10m,
      'edging_cement_bag_kg', p_edging_cement_bag_kg
    )
  );
  return p_business_id;
end;
$function$;