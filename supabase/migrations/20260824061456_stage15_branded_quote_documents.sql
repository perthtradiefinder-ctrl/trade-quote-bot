-- Stage 15: immutable branded quote document metadata and private PDF storage.

create table public.quote_documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_version_id uuid not null,
  bucket_id text not null default 'quickquote-quote-pdfs'
    check (bucket_id = 'quickquote-quote-pdfs'),
  object_path text not null check (
    char_length(object_path) between 80 and 900
    and object_path !~ '(^|/)\.\.?(/|$)'
  ),
  sha256_checksum text not null check (sha256_checksum ~ '^[0-9a-f]{64}$'),
  byte_size bigint not null check (byte_size between 1000 and 10485760),
  generated_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, quote_version_id),
  unique (bucket_id, object_path),
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id)
    on delete restrict
);

create index quote_documents_business_created_idx
  on public.quote_documents (business_id, created_at desc, quote_version_id);

create trigger quote_documents_immutable
before update or delete on public.quote_documents
for each row execute function private.prevent_quote_document_mutation();

alter table public.quote_documents enable row level security;
alter table public.quote_documents force row level security;

create policy quote_documents_select_member
on public.quote_documents
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.quote_documents from public, anon, authenticated, service_role;
grant select on table public.quote_documents to authenticated;
grant select, insert on table public.quote_documents to service_role;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
) values (
  'quickquote-quote-pdfs',
  'quickquote-quote-pdfs',
  false,
  10485760,
  array['application/pdf']::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Paths are business-id/quote-version-id/checksum.pdf. The helper compares
-- text representations instead of casting attacker-controlled path segments.
create or replace function private.quote_pdf_path_has_role(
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
    and pg_catalog.split_part(p_object_name, '/', 3) ~ '^[0-9a-f]{64}[.]pdf$'
    and exists (
      select 1
      from public.quote_versions version
      where version.business_id::text = pg_catalog.split_part(p_object_name, '/', 1)
        and version.id::text = pg_catalog.split_part(p_object_name, '/', 2)
        and private.has_business_role(version.business_id, p_allowed_roles)
    );
$$;

revoke all on function private.quote_pdf_path_has_role(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function private.quote_pdf_path_has_role(text, text[])
  to authenticated;

create policy quickquote_quote_pdfs_select_member
on storage.objects for select to authenticated
using (
  bucket_id = 'quickquote-quote-pdfs'
  and storage.allow_any_operation(
    array['object.get_authenticated_info', 'object.get_authenticated']::text[]
  )
  and (select private.quote_pdf_path_has_role(
    name,
    array['owner', 'admin', 'estimator', 'viewer']::text[]
  ))
);

create policy quickquote_quote_pdfs_insert_estimator
on storage.objects for insert to authenticated
with check (
  bucket_id = 'quickquote-quote-pdfs'
  and owner_id = (select auth.uid())::text
  and (select private.quote_pdf_path_has_role(
    name,
    array['owner', 'admin', 'estimator']::text[]
  ))
);

create or replace function public.api_get_quote_document_bundle(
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
  caller_id uuid := auth.uid();
  result jsonb;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.is_active_business_member(p_business_id) then
    raise exception using errcode = '42501', message = 'Business access is required';
  end if;

  select pg_catalog.jsonb_build_object(
    'schemaVersion', 1,
    'business', pg_catalog.jsonb_build_object(
      'id', business.id,
      'displayName', business.display_name,
      'legalName', profile.legal_name,
      'abn', profile.abn,
      'contactName', profile.contact_name,
      'contactEmail', profile.contact_email,
      'contactPhone', profile.contact_phone,
      'addressLine1', profile.address_line_1,
      'addressLine2', profile.address_line_2,
      'suburb', profile.suburb,
      'state', profile.state,
      'postcode', profile.postcode,
      'website', profile.website,
      'gstRegistered', profile.gst_registered,
      'currencyCode', profile.currency_code
    ),
    'customer', pg_catalog.jsonb_build_object(
      'id', customer.id,
      'displayName', customer.display_name,
      'email', customer.email,
      'phone', customer.phone
    ),
    'job', pg_catalog.jsonb_build_object(
      'id', job.id,
      'label', job.label,
      'description', job.description,
      'addressLine1', job.address_line_1,
      'suburb', job.suburb,
      'state', job.state,
      'postcode', job.postcode
    ),
    'quote', pg_catalog.jsonb_build_object(
      'id', quote.id,
      'quoteNumber', quote.quote_number,
      'status', quote.status,
      'versionId', version.id,
      'versionNumber', version.version_number,
      'createdAt', version.created_at
    ),
    'document', pg_catalog.jsonb_build_object(
      'customerMessage', version.customer_message,
      'assumptions', version.assumptions,
      'exclusions', coalesce(exclusion.exclusions, '[]'::jsonb),
      'confirmationItems', version.confirmation_items,
      'paymentTerms', version.payment_terms_snapshot,
      'validUntil', version.valid_until
    ),
    'calculation', pg_catalog.jsonb_build_object(
      'engineVersion', snapshot.engine_version,
      'inputHash', snapshot.input_hash,
      'subtotalCentsExGst', snapshot.subtotal_cents_ex_gst,
      'gstCents', snapshot.gst_cents,
      'totalCentsIncGst', snapshot.total_cents_inc_gst,
      'depositCentsIncGst', snapshot.deposit_cents_inc_gst
    ),
    'lines', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'lineNumber', line.line_number,
          'itemCode', line.item_code,
          'itemName', line.item_name,
          'itemType', line.item_type,
          'unitCode', line.unit_code,
          'quantity', line.quantity::text,
          'priceBookVersionNumber', line.price_book_version_number,
          'lineSellCentsExGst', line.line_sell_cents_ex_gst,
          'gstCents', line.gst_cents,
          'lineTotalCentsIncGst', line.line_total_cents_inc_gst
        )
        order by line.line_number
      )
      from public.quote_version_lines line
      where line.business_id = version.business_id
        and line.quote_version_id = version.id
    ), '[]'::jsonb),
    'pdf', case when pdf.id is null then null else pg_catalog.jsonb_build_object(
      'id', pdf.id,
      'bucketId', pdf.bucket_id,
      'objectPath', pdf.object_path,
      'sha256Checksum', pdf.sha256_checksum,
      'byteSize', pdf.byte_size,
      'createdAt', pdf.created_at
    ) end
  )
  into result
  from public.quote_versions version
  join public.quotes quote
    on quote.business_id = version.business_id and quote.id = version.quote_id
  join public.jobs job
    on job.business_id = quote.business_id and job.id = quote.job_id
  join public.customers customer
    on customer.business_id = job.business_id and customer.id = job.customer_id
  join public.businesses business
    on business.id = version.business_id
  join public.business_profiles profile
    on profile.business_id = version.business_id
  join public.pricing_calculation_snapshots snapshot
    on snapshot.business_id = version.business_id
    and snapshot.id = version.pricing_calculation_snapshot_id
  left join public.quote_version_exclusions exclusion
    on exclusion.business_id = version.business_id
    and exclusion.quote_version_id = version.id
  left join public.quote_documents pdf
    on pdf.business_id = version.business_id
    and pdf.quote_version_id = version.id
  where version.business_id = p_business_id
    and version.id = p_quote_version_id;

  if result is null then
    raise exception using errcode = '42501', message = 'Quote version is unavailable';
  end if;

  return result;
end;
$$;

create or replace function public.api_register_quote_pdf(
  p_business_id uuid,
  p_quote_version_id uuid,
  p_sha256_checksum text,
  p_byte_size bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_checksum text := lower(trim(p_sha256_checksum));
  expected_path text;
  saved public.quote_documents%rowtype;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(
    p_business_id,
    array['owner', 'admin', 'estimator']::text[]
  ) then
    raise exception using errcode = '42501', message = 'Quote document write access is required';
  end if;

  if clean_checksum !~ '^[0-9a-f]{64}$'
    or p_byte_size not between 1000 and 10485760
    or not exists (
      select 1 from public.quote_versions version
      where version.business_id = p_business_id
        and version.id = p_quote_version_id
    ) then
    raise exception using errcode = '22023', message = 'Quote PDF metadata is invalid';
  end if;

  expected_path := p_business_id::text || '/' || p_quote_version_id::text
    || '/' || clean_checksum || '.pdf';

  insert into public.quote_documents (
    business_id,
    quote_version_id,
    object_path,
    sha256_checksum,
    byte_size,
    generated_by_user_id
  ) values (
    p_business_id,
    p_quote_version_id,
    expected_path,
    clean_checksum,
    p_byte_size,
    caller_id
  )
  on conflict (business_id, quote_version_id) do nothing;

  select document.*
  into saved
  from public.quote_documents document
  where document.business_id = p_business_id
    and document.quote_version_id = p_quote_version_id;

  if saved.id is null
    or saved.object_path <> expected_path
    or saved.sha256_checksum <> clean_checksum
    or saved.byte_size <> p_byte_size then
    raise exception using
      errcode = '22023',
      message = 'The saved PDF does not match this immutable quote version';
  end if;

  return pg_catalog.jsonb_build_object(
    'documentId', saved.id,
    'bucketId', saved.bucket_id,
    'objectPath', saved.object_path,
    'sha256Checksum', saved.sha256_checksum,
    'byteSize', saved.byte_size,
    'createdAt', saved.created_at
  );
end;
$$;

revoke all on function public.api_get_quote_document_bundle(uuid, uuid)
  from public, anon;
grant execute on function public.api_get_quote_document_bundle(uuid, uuid)
  to authenticated;

revoke all on function public.api_register_quote_pdf(uuid, uuid, text, bigint)
  from public, anon;
grant execute on function public.api_register_quote_pdf(uuid, uuid, text, bigint)
  to authenticated;
