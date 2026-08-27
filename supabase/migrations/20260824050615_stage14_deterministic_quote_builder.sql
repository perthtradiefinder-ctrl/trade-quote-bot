-- Stage 14: persist quote exclusions beside each immutable quote version and
-- expose one authenticated transactional wrapper for the deterministic builder.

create table public.quote_version_exclusions (
  quote_version_id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  exclusions jsonb not null default '[]'::jsonb check (jsonb_typeof(exclusions) = 'array'),
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, quote_version_id),
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id)
    on delete restrict
);

create index quote_version_exclusions_business_created_idx
  on public.quote_version_exclusions (business_id, created_at desc, quote_version_id);

create trigger quote_version_exclusions_immutable
before update or delete on public.quote_version_exclusions
for each row execute function private.prevent_quote_document_mutation();

alter table public.quote_version_exclusions enable row level security;
alter table public.quote_version_exclusions force row level security;

create policy quote_version_exclusions_select_member
on public.quote_version_exclusions
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.quote_version_exclusions from public, anon, authenticated, service_role;
grant select on table public.quote_version_exclusions to authenticated;
grant select, insert on table public.quote_version_exclusions to service_role;

create or replace function public.api_create_quote_version_v2(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_customer_id uuid,
  p_job_id uuid,
  p_calculation jsonb,
  p_document jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  result jsonb;
  target_version_id uuid;
  requested_exclusions jsonb := coalesce(p_document -> 'exclusions', '[]'::jsonb);
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Quote write access is required';
  end if;

  if pg_catalog.jsonb_typeof(p_document) <> 'object'
    or pg_catalog.jsonb_typeof(requested_exclusions) <> 'array' then
    raise exception using errcode = '22023', message = 'Quote exclusions are invalid';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(requested_exclusions) exclusion(value)
    where pg_catalog.jsonb_typeof(exclusion.value) <> 'string'
      or char_length(trim(exclusion.value #>> '{}')) not between 1 and 2000
  ) then
    raise exception using errcode = '22023', message = 'Quote exclusions are invalid';
  end if;

  result := public.api_create_quote_version(
    p_business_id,
    p_idempotency_key,
    p_customer_id,
    p_job_id,
    p_calculation,
    p_document
  );

  target_version_id := (result ->> 'versionId')::uuid;

  insert into public.quote_version_exclusions (
    quote_version_id,
    business_id,
    exclusions,
    created_by_user_id
  ) values (
    target_version_id,
    p_business_id,
    requested_exclusions,
    caller_id
  )
  on conflict (quote_version_id) do nothing;

  if not exists (
    select 1
    from public.quote_version_exclusions saved
    where saved.quote_version_id = target_version_id
      and saved.business_id = p_business_id
      and saved.exclusions = requested_exclusions
  ) then
    raise exception using errcode = '22023', message = 'Quote exclusions do not match the saved version';
  end if;

  return result || pg_catalog.jsonb_build_object('exclusionsSaved', true);
end;
$$;

revoke all on function public.api_create_quote_version_v2(uuid, uuid, uuid, uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.api_create_quote_version_v2(uuid, uuid, uuid, uuid, jsonb, jsonb)
  to authenticated;
