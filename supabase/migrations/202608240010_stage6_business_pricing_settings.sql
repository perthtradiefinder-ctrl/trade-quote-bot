-- Stage 6: approved per-business inputs consumed by the pricing engine.

create table public.business_pricing_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  default_markup_basis_points integer not null default 3000 check (
    default_markup_basis_points between 0 and 100000
  ),
  material_deposit_basis_points integer not null default 0 check (
    material_deposit_basis_points between 0 and 10000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger business_pricing_settings_set_updated_at
before update on public.business_pricing_settings
for each row execute function private.set_updated_at();

alter table public.business_pricing_settings enable row level security;
alter table public.business_pricing_settings force row level security;

create policy business_pricing_settings_select_member
on public.business_pricing_settings
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.business_pricing_settings from public, anon, authenticated;
grant select on table public.business_pricing_settings to authenticated;

create or replace function public.upsert_business_pricing_settings(
  p_business_id uuid,
  p_default_markup_basis_points integer,
  p_material_deposit_basis_points integer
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

  select exists (
    select 1
    from public.business_pricing_settings settings
    where settings.business_id = p_business_id
  ) into settings_exist;

  insert into public.business_pricing_settings (
    business_id,
    default_markup_basis_points,
    material_deposit_basis_points
  )
  values (
    p_business_id,
    p_default_markup_basis_points,
    p_material_deposit_basis_points
  )
  on conflict (business_id) do update set
    default_markup_basis_points = excluded.default_markup_basis_points,
    material_deposit_basis_points = excluded.material_deposit_basis_points;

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
      'material_deposit_basis_points', p_material_deposit_basis_points
    )
  );

  return p_business_id;
end;
$$;

revoke all on function public.upsert_business_pricing_settings(uuid, integer, integer)
  from public, anon;
grant execute on function public.upsert_business_pricing_settings(uuid, integer, integer)
  to authenticated;
