-- MAKQUOTE V1 hardening: keep customer presentation and AI visualisation outside
-- deterministic commercial calculations, and expose only immutable/sanitized customer data.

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
    and pg_catalog.split_part(p_object_name, '/', 1)
      ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and private.has_business_role(
      pg_catalog.split_part(p_object_name, '/', 1)::uuid,
      p_allowed_roles
    );
$$;

revoke all on function private.brand_asset_path_has_role(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function private.brand_asset_path_has_role(text, text[])
  to authenticated;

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
  border jsonb := coalesce(p_visual_spec -> 'border', '{}'::jsonb);
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(p_business_id, array['owner','admin','estimator']) then
    raise exception using errcode = '42501', message = 'Makeover approval access is required';
  end if;

  if pg_catalog.jsonb_typeof(p_visual_spec) <> 'object'
    or (p_visual_spec - array['product','size','mainColour','pattern','border']::text[]) <> '{}'::jsonb
    or pg_catalog.jsonb_typeof(border) <> 'object'
    or (border - array['enabled','colour','courses','position']::text[]) <> '{}'::jsonb
    or char_length(pg_catalog.btrim(coalesce(p_visual_spec ->> 'product', ''))) not between 2 and 160
    or char_length(pg_catalog.btrim(coalesce(p_visual_spec ->> 'size', ''))) not between 2 and 80
    or char_length(pg_catalog.btrim(coalesce(p_visual_spec ->> 'mainColour', ''))) not between 2 and 80
    or char_length(pg_catalog.btrim(coalesce(p_visual_spec ->> 'pattern', ''))) not between 2 and 120
    or pg_catalog.jsonb_typeof(border -> 'enabled') <> 'boolean'
    or (
      (border ->> 'enabled')::boolean
      and (
        char_length(pg_catalog.btrim(coalesce(border ->> 'colour', ''))) not between 2 and 80
        or coalesce((border ->> 'courses')::integer, 0) not between 1 and 10
        or char_length(pg_catalog.btrim(coalesce(border ->> 'position', ''))) not between 2 and 120
      )
    )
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

  return pg_catalog.jsonb_build_object('makeoverId', target_id, 'approvedAt', pg_catalog.now());
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'Makeover approval is invalid';
end;
$$;

revoke all on function public.api_approve_job_makeover(uuid, uuid, uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.api_approve_job_makeover(uuid, uuid, uuid, uuid, jsonb)
  to authenticated;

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
  allowed_keys text[] := array[
    'includeHeroImage','includeBeforePhoto','includeProjectDetails','includeSelectedProducts',
    'includeScope','includeInclusions','includeExclusions','includeQuoteSummary','includeTerms',
    'includeCustomNotes','showSubtotalExGst','showGst','showDepositAndBalance','customNotes'
  ];
  key text;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if pg_catalog.jsonb_typeof(requested_presentation) <> 'object'
    or (requested_presentation - allowed_keys) <> '{}'::jsonb
    or char_length(coalesce(requested_presentation ->> 'customNotes', '')) > 2000 then
    raise exception using errcode = '22023', message = 'Quote presentation is invalid';
  end if;

  foreach key in array array[
    'includeHeroImage','includeBeforePhoto','includeProjectDetails','includeSelectedProducts',
    'includeScope','includeInclusions','includeExclusions','includeQuoteSummary','includeTerms',
    'includeCustomNotes','showSubtotalExGst','showGst','showDepositAndBalance'
  ]
  loop
    if requested_presentation ? key
      and pg_catalog.jsonb_typeof(requested_presentation -> key) <> 'boolean' then
      raise exception using errcode = '22023', message = 'Quote presentation is invalid';
    end if;
  end loop;
  if requested_presentation ? 'customNotes'
    and pg_catalog.jsonb_typeof(requested_presentation -> 'customNotes') <> 'string' then
    raise exception using errcode = '22023', message = 'Quote presentation is invalid';
  end if;

  result := public.api_create_quote_version_v2(
    p_business_id, p_idempotency_key, p_customer_id, p_job_id, p_calculation, p_document
  );
  target_version_id := (result ->> 'versionId')::uuid;

  select pg_catalog.jsonb_build_object(
    'displayName', business.display_name,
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
  join public.businesses business on business.id = profile.business_id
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

-- Preserve the original Gate 5 customer-safe bundle builder, then enrich it only
-- with immutable presentation/branding and sanitized visual specification data.
alter function private.build_public_customer_quote_bundle(uuid, uuid)
  rename to build_public_customer_quote_bundle_v1;

create or replace function private.build_public_customer_quote_bundle(
  p_business_id uuid,
  p_quote_version_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  base jsonb;
  presentation_record public.quote_version_presentations%rowtype;
  visual_record public.quote_version_visuals%rowtype;
begin
  base := private.build_public_customer_quote_bundle_v1(p_business_id, p_quote_version_id);
  select p.* into presentation_record
  from public.quote_version_presentations p
  where p.business_id = p_business_id and p.quote_version_id = p_quote_version_id;
  select v.* into visual_record
  from public.quote_version_visuals v
  where v.business_id = p_business_id and v.quote_version_id = p_quote_version_id;

  return base || pg_catalog.jsonb_build_object(
    'presentation', coalesce(presentation_record.presentation, '{}'::jsonb),
    'branding', coalesce(presentation_record.branding_snapshot, '{}'::jsonb),
    'visual', case when visual_record.quote_version_id is null then null else pg_catalog.jsonb_build_object(
      'makeoverId', visual_record.makeover_id,
      'visualSpec', visual_record.visual_spec,
      'disclaimer', visual_record.disclaimer,
      'hasBeforePhoto', true,
      'hasConceptImage', true
    ) end
  );
end;
$$;

revoke all on function private.build_public_customer_quote_bundle(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.build_public_customer_quote_bundle(uuid, uuid)
  to service_role;

create or replace function public.service_get_customer_quote_visual_asset_by_token(
  p_token_hash text,
  p_asset_kind text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  clean_hash text := pg_catalog.lower(pg_catalog.btrim(p_token_hash));
  clean_kind text := pg_catalog.lower(pg_catalog.btrim(p_asset_kind));
  resolved record;
begin
  if current_user <> 'service_role' then
    raise exception using errcode = '42501', message = 'Trusted server access is required';
  end if;
  if clean_hash !~ '^[0-9a-f]{64}$' or clean_kind not in ('before','concept') then
    raise exception using errcode = '42501', message = 'Customer quote asset is unavailable';
  end if;

  select token.quote_version_id, visual.source_job_file_id, visual.concept_job_file_id,
         token.expires_at, token.revoked_at, quote.current_version_number, version.version_number
  into resolved
  from public.quote_customer_response_tokens token
  join public.quotes quote on quote.business_id = token.business_id and quote.id = token.quote_id
  join public.quote_versions version on version.business_id = token.business_id and version.id = token.quote_version_id
  join public.quote_version_visuals visual on visual.business_id = token.business_id and visual.quote_version_id = token.quote_version_id
  where token.token_hash = clean_hash;

  if not found or resolved.revoked_at is not null or resolved.expires_at <= pg_catalog.now()
    or resolved.current_version_number <> resolved.version_number then
    raise exception using errcode = '42501', message = 'Customer quote asset is unavailable';
  end if;

  return (
    select pg_catalog.jsonb_build_object('bucketId', file.bucket_id, 'objectPath', file.object_path, 'mimeType', file.mime_type)
    from public.job_files file
    where file.id = case when clean_kind = 'before' then resolved.source_job_file_id else resolved.concept_job_file_id end
  );
end;
$$;

revoke all on function public.service_get_customer_quote_visual_asset_by_token(text, text)
  from public, anon, authenticated;
grant execute on function public.service_get_customer_quote_visual_asset_by_token(text, text)
  to service_role;
