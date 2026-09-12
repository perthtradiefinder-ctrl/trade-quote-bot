-- MAKQUOTE V1: contractor branding, approved paving makeover evidence, and
-- immutable customer-quote presentation snapshots. No financial values are
-- introduced or calculated here.

alter table public.business_profiles
  add column if not exists brand_primary_color text not null default '#1F2328',
  add column if not exists brand_accent_color text not null default '#FF6400',
  add column if not exists brand_tagline text,
  add constraint business_profiles_brand_primary_color_check
    check (brand_primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint business_profiles_brand_accent_color_check
    check (brand_accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint business_profiles_brand_tagline_check
    check (brand_tagline is null or char_length(trim(brand_tagline)) between 2 and 160);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'makquote-brand-assets', 'makquote-brand-assets', false, 5242880,
  array['image/png','image/jpeg','image/webp','image/svg+xml']::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.brand_asset_path_has_role(
  p_object_name text,
  p_allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.has_business_role(
      nullif(pg_catalog.split_part(p_object_name, '/', 1), '')::uuid,
      p_allowed_roles
    );
$$;

revoke all on function private.brand_asset_path_has_role(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function private.brand_asset_path_has_role(text, text[])
  to authenticated;

create policy makquote_brand_assets_select_member
on storage.objects for select to authenticated
using (
  bucket_id = 'makquote-brand-assets'
  and (select private.brand_asset_path_has_role(
    name, array['owner','admin','estimator','viewer']::text[]
  ))
);

create policy makquote_brand_assets_insert_manager
on storage.objects for insert to authenticated
with check (
  bucket_id = 'makquote-brand-assets'
  and owner_id = (select auth.uid())::text
  and (select private.brand_asset_path_has_role(
    name, array['owner','admin']::text[]
  ))
);

create or replace function public.api_update_business_branding(
  p_business_id uuid,
  p_primary_color text,
  p_accent_color text,
  p_tagline text default null,
  p_logo_storage_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_primary text := upper(trim(p_primary_color));
  clean_accent text := upper(trim(p_accent_color));
  clean_tagline text := nullif(trim(p_tagline), '');
  clean_logo text := nullif(trim(p_logo_storage_path), '');
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.can_manage_business(p_business_id) then
    raise exception using errcode = '42501', message = 'Business manager access is required';
  end if;
  if clean_primary !~ '^#[0-9A-F]{6}$' or clean_accent !~ '^#[0-9A-F]{6}$'
    or (clean_tagline is not null and char_length(clean_tagline) not between 2 and 160) then
    raise exception using errcode = '22023', message = 'Brand settings are invalid';
  end if;
  if clean_logo is not null then
    if pg_catalog.split_part(clean_logo, '/', 1) <> p_business_id::text
      or clean_logo ~ '(^|/)\.\.?(/|$)'
      or not exists (
        select 1 from storage.objects object
        where object.bucket_id = 'makquote-brand-assets'
          and object.name = clean_logo
      ) then
      raise exception using errcode = '22023', message = 'Brand logo is unavailable';
    end if;
  end if;

  update public.business_profiles profile
  set brand_primary_color = clean_primary,
      brand_accent_color = clean_accent,
      brand_tagline = clean_tagline,
      logo_storage_path = coalesce(clean_logo, profile.logo_storage_path)
  where profile.business_id = p_business_id;
  if not found then
    raise exception using errcode = '42501', message = 'Business profile is unavailable';
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'business.branding_updated', 'business_profile', p_business_id::text,
    pg_catalog.jsonb_build_object(
      'primary_color', clean_primary,
      'accent_color', clean_accent,
      'tagline_present', clean_tagline is not null,
      'logo_present', clean_logo is not null
    )
  );

  return pg_catalog.jsonb_build_object(
    'primaryColor', clean_primary,
    'accentColor', clean_accent,
    'tagline', clean_tagline,
    'logoStoragePath', (select logo_storage_path from public.business_profiles where business_id = p_business_id)
  );
end;
$$;

revoke all on function public.api_update_business_branding(uuid, text, text, text, text)
  from public, anon;
grant execute on function public.api_update_business_branding(uuid, text, text, text, text)
  to authenticated;

create table public.job_makeovers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  job_id uuid not null,
  source_job_file_id uuid not null,
  concept_job_file_id uuid not null,
  visual_spec jsonb not null check (pg_catalog.jsonb_typeof(visual_spec) = 'object'),
  approved_by_user_id uuid not null,
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, job_id) references public.jobs(business_id, id) on delete restrict,
  foreign key (business_id, source_job_file_id) references public.job_files(business_id, id) on delete restrict,
  foreign key (business_id, concept_job_file_id) references public.job_files(business_id, id) on delete restrict
);

create index job_makeovers_business_job_approved_idx
  on public.job_makeovers (business_id, job_id, approved_at desc, id);

create trigger job_makeovers_immutable
before update or delete on public.job_makeovers
for each row execute function private.prevent_quote_document_mutation();

alter table public.job_makeovers enable row level security;
alter table public.job_makeovers force row level security;
create policy job_makeovers_select_member on public.job_makeovers
for select to authenticated
using ((select private.is_active_business_member(business_id)));
revoke all on table public.job_makeovers from public, anon, authenticated, service_role;
grant select on table public.job_makeovers to authenticated;
grant select, insert on table public.job_makeovers to service_role;

create or replace function public.api_approve_job_makeover(
  p_business_id uuid,
  p_job_id uuid,
  p_source_job_file_id uuid,
  p_concept_job_file_id uuid,
  p_visual_spec jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_id uuid := gen_random_uuid();
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(p_business_id, array['owner','admin','estimator']) then
    raise exception using errcode = '42501', message = 'Makeover approval access is required';
  end if;
  if pg_catalog.jsonb_typeof(p_visual_spec) <> 'object'
    or not exists (
      select 1 from public.jobs job
      where job.business_id = p_business_id and job.id = p_job_id
    )
    or not exists (
      select 1 from public.job_files file
      where file.business_id = p_business_id and file.job_id = p_job_id
        and file.id = p_source_job_file_id and file.mime_type like 'image/%'
    )
    or not exists (
      select 1 from public.job_files file
      where file.business_id = p_business_id and file.job_id = p_job_id
        and file.id = p_concept_job_file_id and file.mime_type like 'image/%'
    ) then
    raise exception using errcode = '22023', message = 'Makeover approval is invalid';
  end if;

  insert into public.job_makeovers (
    id, business_id, job_id, source_job_file_id, concept_job_file_id,
    visual_spec, approved_by_user_id
  ) values (
    target_id, p_business_id, p_job_id, p_source_job_file_id, p_concept_job_file_id,
    p_visual_spec, caller_id
  );

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'job_makeover.approved', 'job_makeover', target_id::text,
    pg_catalog.jsonb_build_object('job_id', p_job_id)
  );

  return pg_catalog.jsonb_build_object('makeoverId', target_id, 'approvedAt', now());
end;
$$;

revoke all on function public.api_approve_job_makeover(uuid, uuid, uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.api_approve_job_makeover(uuid, uuid, uuid, uuid, jsonb)
  to authenticated;

create table public.quote_version_presentations (
  quote_version_id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  presentation jsonb not null check (pg_catalog.jsonb_typeof(presentation) = 'object'),
  branding_snapshot jsonb not null check (pg_catalog.jsonb_typeof(branding_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  unique (business_id, quote_version_id),
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id) on delete restrict
);

create trigger quote_version_presentations_immutable
before update or delete on public.quote_version_presentations
for each row execute function private.prevent_quote_document_mutation();
alter table public.quote_version_presentations enable row level security;
alter table public.quote_version_presentations force row level security;
create policy quote_version_presentations_select_member on public.quote_version_presentations
for select to authenticated
using ((select private.is_active_business_member(business_id)));
revoke all on table public.quote_version_presentations from public, anon, authenticated, service_role;
grant select on table public.quote_version_presentations to authenticated;
grant select, insert on table public.quote_version_presentations to service_role;

create table public.quote_version_visuals (
  quote_version_id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  makeover_id uuid not null,
  source_job_file_id uuid not null,
  concept_job_file_id uuid not null,
  visual_spec jsonb not null check (pg_catalog.jsonb_typeof(visual_spec) = 'object'),
  disclaimer text not null,
  created_at timestamptz not null default now(),
  unique (business_id, quote_version_id),
  foreign key (business_id, quote_version_id) references public.quote_versions(business_id, id) on delete restrict,
  foreign key (business_id, makeover_id) references public.job_makeovers(business_id, id) on delete restrict,
  foreign key (business_id, source_job_file_id) references public.job_files(business_id, id) on delete restrict,
  foreign key (business_id, concept_job_file_id) references public.job_files(business_id, id) on delete restrict
);

create trigger quote_version_visuals_immutable
before update or delete on public.quote_version_visuals
for each row execute function private.prevent_quote_document_mutation();
alter table public.quote_version_visuals enable row level security;
alter table public.quote_version_visuals force row level security;
create policy quote_version_visuals_select_member on public.quote_version_visuals
for select to authenticated
using ((select private.is_active_business_member(business_id)));
revoke all on table public.quote_version_visuals from public, anon, authenticated, service_role;
grant select on table public.quote_version_visuals to authenticated;
grant select, insert on table public.quote_version_visuals to service_role;

create or replace function public.api_create_quote_version_v3(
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
  result jsonb;
  target_version_id uuid;
  target_makeover_id uuid;
  requested_presentation jsonb := coalesce(p_document -> 'presentation', '{}'::jsonb);
  branding jsonb;
  makeover public.job_makeovers%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if pg_catalog.jsonb_typeof(requested_presentation) <> 'object' then
    raise exception using errcode = '22023', message = 'Quote presentation is invalid';
  end if;

  result := public.api_create_quote_version_v2(
    p_business_id, p_idempotency_key, p_customer_id, p_job_id, p_calculation, p_document
  );
  target_version_id := (result ->> 'versionId')::uuid;

  select pg_catalog.jsonb_build_object(
    'legalName', profile.legal_name,
    'abn', profile.abn,
    'contactName', profile.contact_name,
    'contactEmail', profile.contact_email,
    'contactPhone', profile.contact_phone,
    'website', profile.website,
    'logoStoragePath', profile.logo_storage_path,
    'primaryColor', profile.brand_primary_color,
    'accentColor', profile.brand_accent_color,
    'tagline', profile.brand_tagline
  ) into branding
  from public.business_profiles profile
  where profile.business_id = p_business_id;

  insert into public.quote_version_presentations (
    quote_version_id, business_id, presentation, branding_snapshot
  ) values (target_version_id, p_business_id, requested_presentation, coalesce(branding, '{}'::jsonb))
  on conflict (quote_version_id) do nothing;

  begin
    target_makeover_id := nullif(p_document ->> 'makeoverId', '')::uuid;
  exception when invalid_text_representation then
    raise exception using errcode = '22023', message = 'Quote makeover is invalid';
  end;

  if target_makeover_id is not null then
    select m.* into makeover
    from public.job_makeovers m
    where m.id = target_makeover_id
      and m.business_id = p_business_id
      and m.job_id = p_job_id;
    if makeover.id is null then
      raise exception using errcode = '22023', message = 'Approved makeover is unavailable';
    end if;
    insert into public.quote_version_visuals (
      quote_version_id, business_id, makeover_id, source_job_file_id,
      concept_job_file_id, visual_spec, disclaimer
    ) values (
      target_version_id, p_business_id, makeover.id, makeover.source_job_file_id,
      makeover.concept_job_file_id, makeover.visual_spec,
      'Concept visualisation is indicative only. Final appearance may vary due to site conditions, lighting, product batch variation and installation details. Confirmed quote specifications and measurements remain authoritative.'
    ) on conflict (quote_version_id) do nothing;
  end if;

  return result || pg_catalog.jsonb_build_object(
    'presentationSaved', true,
    'makeoverSaved', target_makeover_id is not null
  );
end;
$$;

revoke all on function public.api_create_quote_version_v3(uuid, uuid, uuid, uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.api_create_quote_version_v3(uuid, uuid, uuid, uuid, jsonb, jsonb)
  to authenticated;

create or replace function public.api_get_quote_document_bundle_v2(
  p_business_id uuid,
  p_quote_version_id uuid
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  base jsonb;
  presentation_record public.quote_version_presentations%rowtype;
  visual_record public.quote_version_visuals%rowtype;
  source_file public.job_files%rowtype;
  concept_file public.job_files%rowtype;
begin
  base := public.api_get_quote_document_bundle(p_business_id, p_quote_version_id);
  select p.* into presentation_record from public.quote_version_presentations p
    where p.business_id = p_business_id and p.quote_version_id = p_quote_version_id;
  select v.* into visual_record from public.quote_version_visuals v
    where v.business_id = p_business_id and v.quote_version_id = p_quote_version_id;
  if visual_record.quote_version_id is not null then
    select f.* into source_file from public.job_files f where f.business_id = p_business_id and f.id = visual_record.source_job_file_id;
    select f.* into concept_file from public.job_files f where f.business_id = p_business_id and f.id = visual_record.concept_job_file_id;
  end if;
  return base || pg_catalog.jsonb_build_object(
    'presentation', coalesce(presentation_record.presentation, '{}'::jsonb),
    'branding', coalesce(presentation_record.branding_snapshot, '{}'::jsonb),
    'visual', case when visual_record.quote_version_id is null then null else pg_catalog.jsonb_build_object(
      'makeoverId', visual_record.makeover_id,
      'visualSpec', visual_record.visual_spec,
      'disclaimer', visual_record.disclaimer,
      'sourceBucketId', source_file.bucket_id,
      'sourceObjectPath', source_file.object_path,
      'conceptBucketId', concept_file.bucket_id,
      'conceptObjectPath', concept_file.object_path
    ) end
  );
end;
$$;

revoke all on function public.api_get_quote_document_bundle_v2(uuid, uuid) from public, anon;
grant execute on function public.api_get_quote_document_bundle_v2(uuid, uuid) to authenticated;
