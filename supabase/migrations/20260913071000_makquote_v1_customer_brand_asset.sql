-- Keep private logo storage paths out of the public customer bundle. The exact
-- snapshotted logo is fetched only through the service-role token-validated asset path.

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
  brand jsonb := '{}'::jsonb;
begin
  base := private.build_public_customer_quote_bundle_v1(p_business_id, p_quote_version_id);
  select p.* into presentation_record
  from public.quote_version_presentations p
  where p.business_id = p_business_id and p.quote_version_id = p_quote_version_id;
  select v.* into visual_record
  from public.quote_version_visuals v
  where v.business_id = p_business_id and v.quote_version_id = p_quote_version_id;
  brand := coalesce(presentation_record.branding_snapshot, '{}'::jsonb);

  return base || pg_catalog.jsonb_build_object(
    'presentation', coalesce(presentation_record.presentation, '{}'::jsonb),
    'branding', pg_catalog.jsonb_build_object(
      'displayName', brand -> 'displayName',
      'legalName', brand -> 'legalName',
      'abn', brand -> 'abn',
      'contactName', brand -> 'contactName',
      'contactEmail', brand -> 'contactEmail',
      'contactPhone', brand -> 'contactPhone',
      'website', brand -> 'website',
      'primaryColor', brand -> 'primaryColor',
      'accentColor', brand -> 'accentColor',
      'tagline', brand -> 'tagline',
      'hasLogo', nullif(brand ->> 'logoStoragePath', '') is not null
    ),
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

create or replace function public.service_get_customer_quote_brand_asset_by_token(
  p_token_hash text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  clean_hash text := pg_catalog.lower(pg_catalog.btrim(p_token_hash));
  resolved record;
  logo_path text;
  logo_object record;
begin
  if current_user <> 'service_role' then
    raise exception using errcode = '42501', message = 'Trusted server access is required';
  end if;
  if clean_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'Customer quote asset is unavailable';
  end if;

  select token.business_id, token.quote_version_id, token.expires_at, token.revoked_at,
         quote.current_version_number, version.version_number,
         presentation.branding_snapshot
  into resolved
  from public.quote_customer_response_tokens token
  join public.quotes quote on quote.business_id = token.business_id and quote.id = token.quote_id
  join public.quote_versions version on version.business_id = token.business_id and version.id = token.quote_version_id
  join public.quote_version_presentations presentation on presentation.business_id = token.business_id and presentation.quote_version_id = token.quote_version_id
  where token.token_hash = clean_hash;

  if not found or resolved.revoked_at is not null or resolved.expires_at <= pg_catalog.now()
    or resolved.current_version_number <> resolved.version_number then
    raise exception using errcode = '42501', message = 'Customer quote asset is unavailable';
  end if;

  logo_path := nullif(resolved.branding_snapshot ->> 'logoStoragePath', '');
  if logo_path is null then
    raise exception using errcode = '42501', message = 'Customer quote asset is unavailable';
  end if;

  select object.name, object.metadata into logo_object
  from storage.objects object
  where object.bucket_id = 'makquote-brand-assets'
    and object.name = logo_path
    and pg_catalog.split_part(object.name, '/', 1) = resolved.business_id::text;
  if not found then
    raise exception using errcode = '42501', message = 'Customer quote asset is unavailable';
  end if;

  return pg_catalog.jsonb_build_object(
    'bucketId', 'makquote-brand-assets',
    'objectPath', logo_object.name,
    'mimeType', coalesce(logo_object.metadata ->> 'mimetype', 'image/png')
  );
end;
$$;

revoke all on function public.service_get_customer_quote_brand_asset_by_token(text)
  from public, anon, authenticated;
grant execute on function public.service_get_customer_quote_brand_asset_by_token(text)
  to service_role;
