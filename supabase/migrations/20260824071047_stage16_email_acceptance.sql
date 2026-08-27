-- Stage 16: duplicate-safe quote email delivery and public customer acceptance.

create table public.quote_email_deliveries (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  quote_version_id uuid not null,
  quote_document_id uuid not null,
  idempotency_key uuid not null,
  recipient_name text not null check (char_length(trim(recipient_name)) between 2 and 160),
  recipient_email text not null check (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  provider text not null default 'resend' check (provider = 'resend'),
  provider_message_id text,
  status text not null default 'prepared' check (status in ('prepared', 'sent', 'failed')),
  last_error_code text check (
    last_error_code is null or char_length(last_error_code) between 2 and 80
  ),
  attempted_at timestamptz,
  sent_at timestamptz,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, idempotency_key),
  foreign key (business_id, quote_id)
    references public.quotes(business_id, id) on delete restrict,
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id) on delete restrict,
  foreign key (business_id, quote_document_id)
    references public.quote_documents(business_id, id) on delete restrict,
  check ((status = 'sent') = (sent_at is not null)),
  check (provider_message_id is null or char_length(provider_message_id) between 1 and 240)
);

create unique index quote_email_deliveries_provider_message_uidx
  on public.quote_email_deliveries (provider, provider_message_id)
  where provider_message_id is not null;

create index quote_email_deliveries_business_quote_created_idx
  on public.quote_email_deliveries (business_id, quote_id, created_at desc, id);

create index quote_email_deliveries_business_version_idx
  on public.quote_email_deliveries (business_id, quote_version_id, created_at desc);

create index quote_email_deliveries_business_document_idx
  on public.quote_email_deliveries (business_id, quote_document_id);

create table public.quote_acceptance_tokens (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  quote_version_id uuid not null,
  email_delivery_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  first_viewed_at timestamptz,
  last_viewed_at timestamptz,
  view_count integer not null default 0 check (view_count between 0 and 1000000),
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, email_delivery_id),
  foreign key (business_id, quote_id)
    references public.quotes(business_id, id) on delete restrict,
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id) on delete restrict,
  foreign key (business_id, email_delivery_id)
    references public.quote_email_deliveries(business_id, id) on delete restrict,
  check (expires_at > created_at),
  check (first_viewed_at is null or view_count > 0),
  check (last_viewed_at is null or first_viewed_at is not null),
  check (consumed_at is null or revoked_at is null)
);

create index quote_acceptance_tokens_business_quote_created_idx
  on public.quote_acceptance_tokens (business_id, quote_id, created_at desc, id);

create index quote_acceptance_tokens_business_version_idx
  on public.quote_acceptance_tokens (business_id, quote_version_id, created_at desc);

create index quote_acceptance_tokens_active_expiry_idx
  on public.quote_acceptance_tokens (expires_at)
  where consumed_at is null and revoked_at is null;

alter table public.quote_email_deliveries enable row level security;
alter table public.quote_email_deliveries force row level security;
alter table public.quote_acceptance_tokens enable row level security;
alter table public.quote_acceptance_tokens force row level security;

create policy quote_email_deliveries_select_member
on public.quote_email_deliveries for select to authenticated
using ((select private.is_active_business_member(business_id)));

-- Raw token hashes are intentionally not exposed through direct authenticated reads.
revoke all on table public.quote_email_deliveries
  from public, anon, authenticated, service_role;
revoke all on table public.quote_acceptance_tokens
  from public, anon, authenticated, service_role;
grant select on table public.quote_email_deliveries to authenticated;
grant select, insert, update on table public.quote_email_deliveries to service_role;
grant select, insert, update on table public.quote_acceptance_tokens to service_role;

create trigger quote_email_deliveries_set_updated_at
before update on public.quote_email_deliveries
for each row execute function private.set_updated_at();

-- Customer-link acceptances are recorded by the system, not attributed to the user
-- who originally sent the link. Existing staff-recorded acceptance paths stay unchanged.
alter table public.quote_acceptances
  alter column recorded_by_user_id drop not null;

alter table public.quote_acceptances
  add constraint quote_acceptances_recorder_contract check (
    (acceptance_method = 'customer_link' and recorded_by_user_id is null)
    or
    (acceptance_method <> 'customer_link' and recorded_by_user_id is not null)
  );

create or replace function private.build_customer_quote_bundle(
  p_business_id uuid,
  p_quote_version_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
        ) order by line.line_number
      )
      from public.quote_version_lines line
      where line.business_id = version.business_id
        and line.quote_version_id = version.id
    ), '[]'::jsonb),
    'pdf', pg_catalog.jsonb_build_object(
      'id', pdf.id,
      'bucketId', pdf.bucket_id,
      'objectPath', pdf.object_path,
      'sha256Checksum', pdf.sha256_checksum,
      'byteSize', pdf.byte_size,
      'createdAt', pdf.created_at
    )
  )
  from public.quote_versions version
  join public.quotes quote
    on quote.business_id = version.business_id and quote.id = version.quote_id
  join public.jobs job
    on job.business_id = quote.business_id and job.id = quote.job_id
  join public.customers customer
    on customer.business_id = job.business_id and customer.id = job.customer_id
  join public.businesses business on business.id = version.business_id
  join public.business_profiles profile on profile.business_id = version.business_id
  join public.pricing_calculation_snapshots snapshot
    on snapshot.business_id = version.business_id
    and snapshot.id = version.pricing_calculation_snapshot_id
  join public.quote_documents pdf
    on pdf.business_id = version.business_id and pdf.quote_version_id = version.id
  left join public.quote_version_exclusions exclusion
    on exclusion.business_id = version.business_id
    and exclusion.quote_version_id = version.id
  where version.business_id = p_business_id
    and version.id = p_quote_version_id;
$$;

revoke all on function private.build_customer_quote_bundle(uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.api_prepare_quote_delivery(
  p_business_id uuid,
  p_quote_version_id uuid,
  p_idempotency_key uuid,
  p_delivery_id uuid,
  p_token_id uuid,
  p_token_hash text,
  p_token_expires_at timestamptz,
  p_recipient_name text,
  p_recipient_email text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_name text := trim(p_recipient_name);
  clean_email text := lower(trim(p_recipient_email));
  clean_hash text := lower(trim(p_token_hash));
  target_quote_id uuid;
  target_document_id uuid;
  target_current_version integer;
  target_version_number integer;
  target_quote_status text;
  target_valid_until date;
  saved_delivery public.quote_email_deliveries%rowtype;
  saved_token public.quote_acceptance_tokens%rowtype;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(
    p_business_id,
    array['owner', 'admin', 'estimator']::text[]
  ) then
    raise exception using errcode = '42501', message = 'Quote delivery access is required';
  end if;
  if clean_name is null or char_length(clean_name) not between 2 and 160
    or clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or clean_hash !~ '^[0-9a-f]{64}$'
    or p_token_expires_at not between now() + interval '5 minutes' and now() + interval '31 days' then
    raise exception using errcode = '22023', message = 'Quote delivery details are invalid';
  end if;

  select delivery.* into saved_delivery
  from public.quote_email_deliveries delivery
  where delivery.business_id = p_business_id
    and delivery.idempotency_key = p_idempotency_key;

  if found then
    select token.* into saved_token
    from public.quote_acceptance_tokens token
    where token.business_id = saved_delivery.business_id
      and token.email_delivery_id = saved_delivery.id;
    if saved_delivery.quote_version_id <> p_quote_version_id
      or saved_delivery.recipient_name <> clean_name
      or saved_delivery.recipient_email <> clean_email
      or saved_token.id is null then
      raise exception using errcode = '22023', message = 'Idempotency key does not match this delivery';
    end if;
    return pg_catalog.jsonb_build_object(
      'deliveryId', saved_delivery.id,
      'tokenId', saved_token.id,
      'tokenHash', saved_token.token_hash,
      'expiresAt', saved_token.expires_at,
      'status', saved_delivery.status,
      'providerMessageId', saved_delivery.provider_message_id
    );
  end if;

  select quote.id, document.id, quote.current_version_number,
         version.version_number, quote.status, version.valid_until
  into target_quote_id, target_document_id, target_current_version,
       target_version_number, target_quote_status, target_valid_until
  from public.quote_versions version
  join public.quotes quote
    on quote.business_id = version.business_id and quote.id = version.quote_id
  join public.quote_documents document
    on document.business_id = version.business_id
    and document.quote_version_id = version.id
  where version.business_id = p_business_id
    and version.id = p_quote_version_id
  for update of quote;

  if not found then
    raise exception using errcode = '42501', message = 'Quote version is unavailable';
  end if;
  if target_version_number <> target_current_version
    or target_quote_status not in ('draft', 'sent')
    or (target_valid_until is not null and target_valid_until < current_date) then
    raise exception using errcode = '55000', message = 'This quote version cannot be sent';
  end if;

  update public.quote_acceptance_tokens token
  set revoked_at = now()
  where token.business_id = p_business_id
    and token.quote_id = target_quote_id
    and token.consumed_at is null
    and token.revoked_at is null;

  insert into public.quote_email_deliveries (
    id, business_id, quote_id, quote_version_id, quote_document_id,
    idempotency_key, recipient_name, recipient_email, created_by_user_id
  ) values (
    p_delivery_id, p_business_id, target_quote_id, p_quote_version_id,
    target_document_id, p_idempotency_key, clean_name, clean_email, caller_id
  ) returning * into saved_delivery;

  insert into public.quote_acceptance_tokens (
    id, business_id, quote_id, quote_version_id, email_delivery_id,
    token_hash, expires_at, created_by_user_id
  ) values (
    p_token_id, p_business_id, target_quote_id, p_quote_version_id,
    saved_delivery.id, clean_hash, p_token_expires_at, caller_id
  ) returning * into saved_token;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'quote.delivery_prepared', 'quote', target_quote_id::text,
    pg_catalog.jsonb_build_object(
      'quote_version_id', p_quote_version_id,
      'delivery_id', saved_delivery.id,
      'recipient_email', clean_email,
      'provider', 'resend'
    )
  );

  return pg_catalog.jsonb_build_object(
    'deliveryId', saved_delivery.id,
    'tokenId', saved_token.id,
    'tokenHash', saved_token.token_hash,
    'expiresAt', saved_token.expires_at,
    'status', saved_delivery.status,
    'providerMessageId', saved_delivery.provider_message_id
  );
end;
$$;

create or replace function public.api_complete_quote_delivery(
  p_business_id uuid,
  p_delivery_id uuid,
  p_provider_message_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_provider_id text := trim(p_provider_message_id);
  delivery public.quote_email_deliveries%rowtype;
  first_completion boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(
    p_business_id,
    array['owner', 'admin', 'estimator']::text[]
  ) then
    raise exception using errcode = '42501', message = 'Quote delivery access is required';
  end if;
  if clean_provider_id is null or char_length(clean_provider_id) not between 1 and 240 then
    raise exception using errcode = '22023', message = 'Email provider response is invalid';
  end if;

  select row.* into delivery
  from public.quote_email_deliveries row
  where row.business_id = p_business_id and row.id = p_delivery_id
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'Quote delivery is unavailable';
  end if;
  if delivery.provider_message_id is not null
    and delivery.provider_message_id <> clean_provider_id then
    raise exception using errcode = '22023', message = 'Email provider response does not match';
  end if;

  first_completion := delivery.sent_at is null;
  update public.quote_email_deliveries
  set status = 'sent', provider_message_id = clean_provider_id,
      attempted_at = now(), sent_at = coalesce(sent_at, now()), last_error_code = null
  where business_id = p_business_id and id = p_delivery_id;

  update public.quotes quote
  set status = 'sent'
  where quote.business_id = p_business_id
    and quote.id = delivery.quote_id
    and quote.status in ('draft', 'sent')
    and quote.current_version_number = (
      select version.version_number
      from public.quote_versions version
      where version.business_id = delivery.business_id
        and version.id = delivery.quote_version_id
    );
  if not found then
    raise exception using errcode = '55000', message = 'The quote changed before delivery completed';
  end if;

  if first_completion then
    insert into public.business_audit_events (
      business_id, actor_user_id, action, entity_type, entity_id, event_data
    ) values (
      p_business_id, caller_id, 'quote.email_sent', 'quote', delivery.quote_id::text,
      pg_catalog.jsonb_build_object(
        'quote_version_id', delivery.quote_version_id,
        'delivery_id', delivery.id,
        'recipient_email', delivery.recipient_email,
        'provider', delivery.provider,
        'provider_message_id', clean_provider_id
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'deliveryId', delivery.id,
    'quoteId', delivery.quote_id,
    'quoteVersionId', delivery.quote_version_id,
    'status', 'sent'
  );
end;
$$;

create or replace function public.api_fail_quote_delivery(
  p_business_id uuid,
  p_delivery_id uuid,
  p_error_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_error text := left(regexp_replace(upper(trim(p_error_code)), '[^A-Z0-9_]', '_', 'g'), 80);
  delivery public.quote_email_deliveries%rowtype;
begin
  if caller_id is null or not private.has_business_role(
    p_business_id,
    array['owner', 'admin', 'estimator']::text[]
  ) then
    raise exception using errcode = '42501', message = 'Quote delivery access is required';
  end if;
  if char_length(clean_error) < 2 then clean_error := 'EMAIL_PROVIDER_ERROR'; end if;
  update public.quote_email_deliveries row
  set status = 'failed', attempted_at = now(), last_error_code = clean_error
  where row.business_id = p_business_id
    and row.id = p_delivery_id
    and row.sent_at is null
  returning row.* into delivery;
  if delivery.id is null then return; end if;
  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'quote.email_failed', 'quote', delivery.quote_id::text,
    pg_catalog.jsonb_build_object(
      'quote_version_id', delivery.quote_version_id,
      'delivery_id', delivery.id,
      'error_code', clean_error
    )
  );
end;
$$;

create or replace function public.api_get_public_quote_by_token(
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_hash text := lower(trim(p_token_hash));
  resolved record;
  first_view boolean;
  bundle jsonb;
begin
  if clean_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'Acceptance link is unavailable';
  end if;
  select link.id as token_id, link.business_id, link.quote_id,
         link.quote_version_id, link.email_delivery_id, link.expires_at,
         link.first_viewed_at, link.consumed_at, link.revoked_at,
         quote.status as quote_status,
         quote.current_version_number as current_version,
         version.version_number as token_version,
         version.valid_until
  into resolved
  from public.quote_acceptance_tokens link
  join public.quotes quote
    on quote.business_id = link.business_id and quote.id = link.quote_id
  join public.quote_versions version
    on version.business_id = link.business_id and version.id = link.quote_version_id
  where link.token_hash = clean_hash
  for update of link;
  if not found or resolved.consumed_at is not null or resolved.revoked_at is not null
    or resolved.expires_at <= now() or resolved.quote_status <> 'sent'
    or resolved.current_version <> resolved.token_version
    or (resolved.valid_until is not null and resolved.valid_until < current_date) then
    raise exception using errcode = '42501', message = 'Acceptance link is unavailable';
  end if;

  first_view := resolved.first_viewed_at is null;
  update public.quote_acceptance_tokens
  set first_viewed_at = coalesce(first_viewed_at, now()),
      last_viewed_at = now(), view_count = view_count + 1
  where id = resolved.token_id;
  if first_view then
    insert into public.business_audit_events (
      business_id, actor_user_id, action, entity_type, entity_id, event_data
    ) values (
      resolved.business_id, null, 'quote.viewed', 'quote', resolved.quote_id::text,
      pg_catalog.jsonb_build_object(
        'quote_version_id', resolved.quote_version_id,
        'delivery_id', resolved.email_delivery_id,
        'method', 'customer_link'
      )
    );
  end if;
  bundle := private.build_customer_quote_bundle(resolved.business_id, resolved.quote_version_id);
  if bundle is null then
    raise exception using errcode = '42501', message = 'Acceptance link is unavailable';
  end if;
  return pg_catalog.jsonb_build_object(
    'bundle', bundle,
    'expiresAt', resolved.expires_at,
    'firstViewed', first_view
  );
end;
$$;

create or replace function public.api_accept_public_quote_by_token(
  p_token_hash text,
  p_accepted_by_name text,
  p_accepted_by_email text,
  p_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_hash text := lower(trim(p_token_hash));
  clean_name text := trim(p_accepted_by_name);
  clean_email text := lower(trim(p_accepted_by_email));
  resolved record;
  acceptance_id uuid := gen_random_uuid();
  accepted_at_value timestamptz := now();
  bundle jsonb;
begin
  if not coalesce(p_confirmed, false)
    or clean_hash !~ '^[0-9a-f]{64}$'
    or char_length(clean_name) not between 2 and 160
    or clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception using errcode = '42501', message = 'Acceptance link is unavailable';
  end if;

  select link.id as token_id, link.business_id, link.quote_id,
         link.quote_version_id, link.email_delivery_id, link.expires_at,
         link.consumed_at, link.revoked_at,
         delivery.recipient_email, quote.status as quote_status,
         quote.current_version_number as current_version,
         version.version_number as token_version,
         version.valid_until, quote.job_id as target_job_id
  into resolved
  from public.quote_acceptance_tokens link
  join public.quote_email_deliveries delivery
    on delivery.business_id = link.business_id and delivery.id = link.email_delivery_id
  join public.quotes quote
    on quote.business_id = link.business_id and quote.id = link.quote_id
  join public.quote_versions version
    on version.business_id = link.business_id and version.id = link.quote_version_id
  where link.token_hash = clean_hash
  for update of link, quote;

  if not found or resolved.consumed_at is not null or resolved.revoked_at is not null
    or resolved.expires_at <= now() or resolved.quote_status <> 'sent'
    or resolved.current_version <> resolved.token_version
    or clean_email <> resolved.recipient_email
    or (resolved.valid_until is not null and resolved.valid_until < current_date) then
    raise exception using errcode = '42501', message = 'Acceptance link is unavailable';
  end if;

  insert into public.quote_acceptances (
    id, business_id, quote_id, quote_version_id,
    accepted_by_name, accepted_by_email, acceptance_method,
    recorded_by_user_id, accepted_at
  ) values (
    acceptance_id, resolved.business_id, resolved.quote_id, resolved.quote_version_id,
    clean_name, clean_email, 'customer_link', null, accepted_at_value
  );

  update public.quote_acceptance_tokens
  set consumed_at = accepted_at_value
  where id = resolved.token_id;
  update public.quotes
  set status = 'accepted', accepted_at = accepted_at_value
  where business_id = resolved.business_id and id = resolved.quote_id;
  update public.jobs
  set status = 'accepted'
  where business_id = resolved.business_id and id = resolved.target_job_id;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    resolved.business_id, null, 'quote.accepted.customer_link', 'quote', resolved.quote_id::text,
    pg_catalog.jsonb_build_object(
      'quote_version_id', resolved.quote_version_id,
      'acceptance_id', acceptance_id,
      'delivery_id', resolved.email_delivery_id,
      'acceptance_method', 'customer_link'
    )
  );

  bundle := private.build_customer_quote_bundle(resolved.business_id, resolved.quote_version_id);
  return pg_catalog.jsonb_build_object(
    'acceptanceId', acceptance_id,
    'acceptedAt', accepted_at_value,
    'bundle', bundle
  );
end;
$$;

create or replace function public.api_list_quote_delivery_activity(
  p_business_id uuid,
  p_limit integer default 20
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
  if caller_id is null or not private.is_active_business_member(p_business_id) then
    raise exception using errcode = '42501', message = 'Business access is required';
  end if;
  select coalesce(pg_catalog.jsonb_agg(event order by event.created_at desc), '[]'::jsonb)
  into result
  from (
    select audit.id, audit.action, audit.entity_id as quote_id,
           audit.event_data, audit.created_at
    from public.business_audit_events audit
    where audit.business_id = p_business_id
      and audit.action in (
        'quote.delivery_prepared', 'quote.email_sent', 'quote.email_failed',
        'quote.viewed', 'quote.accepted.customer_link'
      )
    order by audit.created_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) event;
  return result;
end;
$$;

revoke all on function public.api_prepare_quote_delivery(
  uuid, uuid, uuid, uuid, uuid, text, timestamptz, text, text
) from public, anon;
revoke all on function public.api_complete_quote_delivery(uuid, uuid, text)
  from public, anon;
revoke all on function public.api_fail_quote_delivery(uuid, uuid, text)
  from public, anon;
revoke all on function public.api_get_public_quote_by_token(text)
  from public, anon, authenticated;
revoke all on function public.api_accept_public_quote_by_token(text, text, text, boolean)
  from public, anon, authenticated;
revoke all on function public.api_list_quote_delivery_activity(uuid, integer)
  from public, anon;

grant execute on function public.api_prepare_quote_delivery(
  uuid, uuid, uuid, uuid, uuid, text, timestamptz, text, text
) to authenticated;
grant execute on function public.api_complete_quote_delivery(uuid, uuid, text)
  to authenticated;
grant execute on function public.api_fail_quote_delivery(uuid, uuid, text)
  to authenticated;
grant execute on function public.api_get_public_quote_by_token(text)
  to service_role;
grant execute on function public.api_accept_public_quote_by_token(text, text, text, boolean)
  to service_role;
grant execute on function public.api_list_quote_delivery_activity(uuid, integer)
  to authenticated;
