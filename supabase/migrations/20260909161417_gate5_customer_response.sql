-- Gate 5: channel-neutral, tokenised customer response for immutable quote versions.
-- Raw response tokens exist only in the estimator/customer browsers. PostgreSQL stores
-- SHA-256 hashes, and public token RPCs remain service-role-only behind Netlify.

create table public.quote_customer_response_tokens (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  quote_version_id uuid not null,
  creation_idempotency_key uuid not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  recipient_name text not null check (char_length(trim(recipient_name)) between 2 and 160),
  recipient_email text not null check (
    recipient_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  expires_at timestamptz not null,
  first_viewed_at timestamptz,
  last_viewed_at timestamptz,
  view_count integer not null default 0 check (view_count between 0 and 1000000),
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, creation_idempotency_key),
  foreign key (business_id, quote_id)
    references public.quotes(business_id, id) on delete restrict,
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id) on delete restrict,
  check (expires_at > created_at),
  check (first_viewed_at is null or view_count > 0),
  check (last_viewed_at is null or first_viewed_at is not null),
  check (consumed_at is null or revoked_at is null)
);

create index quote_customer_response_tokens_business_quote_idx
  on public.quote_customer_response_tokens (business_id, quote_id, created_at desc, id);

create index quote_customer_response_tokens_business_version_idx
  on public.quote_customer_response_tokens (business_id, quote_version_id, created_at desc);

create index quote_customer_response_tokens_active_expiry_idx
  on public.quote_customer_response_tokens (expires_at)
  where consumed_at is null and revoked_at is null;

create table public.quote_customer_responses (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  quote_version_id uuid not null,
  token_id uuid not null,
  response_type text not null check (response_type in ('accept', 'decline', 'question')),
  responder_name text not null check (char_length(trim(responder_name)) between 2 and 160),
  responder_email text not null check (
    responder_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  question_text text,
  acceptance_id uuid,
  request_idempotency_key uuid not null,
  request_ip_hash text not null check (request_ip_hash ~ '^[0-9a-f]{64}$'),
  user_agent text check (user_agent is null or char_length(user_agent) between 1 and 500),
  recorded_at timestamptz not null default now(),
  unique (business_id, id),
  unique (token_id, request_idempotency_key),
  foreign key (business_id, quote_id)
    references public.quotes(business_id, id) on delete restrict,
  foreign key (business_id, quote_version_id)
    references public.quote_versions(business_id, id) on delete restrict,
  foreign key (business_id, token_id)
    references public.quote_customer_response_tokens(business_id, id) on delete restrict,
  foreign key (business_id, acceptance_id)
    references public.quote_acceptances(business_id, id) on delete restrict,
  check (
    (response_type = 'question' and char_length(trim(question_text)) between 2 and 2000 and acceptance_id is null)
    or
    (response_type = 'accept' and question_text is null and acceptance_id is not null)
    or
    (response_type = 'decline' and question_text is null and acceptance_id is null)
  )
);

create unique index quote_customer_responses_terminal_token_uidx
  on public.quote_customer_responses (token_id)
  where response_type in ('accept', 'decline');

create index quote_customer_responses_business_quote_idx
  on public.quote_customer_responses (business_id, quote_id, recorded_at desc, id);

create index quote_customer_responses_business_version_idx
  on public.quote_customer_responses (business_id, quote_version_id, recorded_at desc, id);

create or replace function private.prevent_customer_response_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '55000', message = 'Customer quote responses are immutable';
end;
$$;

create trigger quote_customer_responses_immutable
before update or delete on public.quote_customer_responses
for each row execute function private.prevent_customer_response_mutation();

alter table public.quote_customer_response_tokens enable row level security;
alter table public.quote_customer_response_tokens force row level security;
alter table public.quote_customer_responses enable row level security;
alter table public.quote_customer_responses force row level security;

create policy quote_customer_responses_select_member
on public.quote_customer_responses for select to authenticated
using ((select private.is_active_business_member(business_id)));

-- Token hashes are never available through direct browser reads. Response evidence is
-- read-only for active business members and can only be appended by the service RPC.
revoke all on table public.quote_customer_response_tokens
  from public, anon, authenticated, service_role;
revoke all on table public.quote_customer_responses
  from public, anon, authenticated, service_role;
grant select on table public.quote_customer_responses to authenticated;

create or replace function private.build_public_customer_quote_bundle(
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
      'displayName', customer.display_name,
      'email', customer.email,
      'phone', customer.phone
    ),
    'job', pg_catalog.jsonb_build_object(
      'label', job.label,
      'description', job.description,
      'addressLine1', job.address_line_1,
      'suburb', job.suburb,
      'state', job.state,
      'postcode', job.postcode
    ),
    'quote', pg_catalog.jsonb_build_object(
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
      'paymentTerms', version.payment_terms_snapshot,
      'validUntil', version.valid_until
    ),
    'calculation', pg_catalog.jsonb_build_object(
      'subtotalCentsExGst', snapshot.subtotal_cents_ex_gst,
      'gstCents', snapshot.gst_cents,
      'totalCentsIncGst', snapshot.total_cents_inc_gst,
      'depositCentsIncGst', snapshot.deposit_cents_inc_gst
    ),
    'lines', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'itemName', line.item_name,
          'itemType', line.item_type,
          'lineTotalCentsIncGst', line.line_total_cents_inc_gst
        ) order by line.line_number
      )
      from public.quote_version_lines line
      where line.business_id = version.business_id
        and line.quote_version_id = version.id
    ), '[]'::jsonb)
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
  left join public.quote_version_exclusions exclusion
    on exclusion.business_id = version.business_id
    and exclusion.quote_version_id = version.id
  where version.business_id = p_business_id
    and version.id = p_quote_version_id;
$$;

create or replace function public.api_prepare_customer_response_link(
  p_business_id uuid,
  p_quote_version_id uuid,
  p_idempotency_key uuid,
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
  clean_hash text := pg_catalog.lower(pg_catalog.btrim(p_token_hash));
  clean_name text := pg_catalog.btrim(p_recipient_name);
  clean_email text := pg_catalog.lower(pg_catalog.btrim(p_recipient_email));
  target record;
  saved public.quote_customer_response_tokens%rowtype;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(
    p_business_id,
    array['owner', 'admin', 'estimator']::text[]
  ) then
    raise exception using errcode = '42501', message = 'Customer response link access is required';
  end if;
  if clean_hash !~ '^[0-9a-f]{64}$'
    or char_length(clean_name) not between 2 and 160
    or clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or p_token_expires_at not between pg_catalog.now() + interval '5 minutes'
      and pg_catalog.now() + interval '31 days' then
    raise exception using errcode = '22023', message = 'Customer response link details are invalid';
  end if;

  select token.* into saved
  from public.quote_customer_response_tokens token
  where token.business_id = p_business_id
    and token.creation_idempotency_key = p_idempotency_key;
  if found then
    if saved.quote_version_id <> p_quote_version_id
      or saved.token_hash <> clean_hash
      or saved.recipient_name <> clean_name
      or saved.recipient_email <> clean_email
      or saved.expires_at <> p_token_expires_at then
      raise exception using errcode = '22023', message = 'Idempotency key does not match this response link';
    end if;
    return pg_catalog.jsonb_build_object(
      'tokenId', saved.id,
      'quoteId', saved.quote_id,
      'quoteVersionId', saved.quote_version_id,
      'recipientName', saved.recipient_name,
      'recipientEmail', saved.recipient_email,
      'expiresAt', saved.expires_at,
      'active', saved.revoked_at is null and saved.consumed_at is null and saved.expires_at > pg_catalog.now()
    );
  end if;

  select quote.id as quote_id, quote.job_id, quote.current_version_number,
         quote.status as quote_status, version.version_number, version.valid_until
  into target
  from public.quote_versions version
  join public.quotes quote
    on quote.business_id = version.business_id and quote.id = version.quote_id
  where version.business_id = p_business_id
    and version.id = p_quote_version_id
    and exists (
      select 1 from public.quote_documents document
      where document.business_id = version.business_id
        and document.quote_version_id = version.id
    )
  for update of quote;

  if not found then
    raise exception using errcode = '42501', message = 'Quote version is unavailable';
  end if;
  if target.version_number <> target.current_version_number
    or target.quote_status not in ('draft', 'sent')
    or (target.valid_until is not null and target.valid_until < current_date) then
    raise exception using errcode = '55000', message = 'This quote version cannot receive a response link';
  end if;

  update public.quote_customer_response_tokens token
  set revoked_at = pg_catalog.now()
  where token.business_id = p_business_id
    and token.quote_id = target.quote_id
    and token.consumed_at is null
    and token.revoked_at is null;

  insert into public.quote_customer_response_tokens (
    id, business_id, quote_id, quote_version_id, creation_idempotency_key,
    token_hash, recipient_name, recipient_email, expires_at, created_by_user_id
  ) values (
    p_token_id, p_business_id, target.quote_id, p_quote_version_id, p_idempotency_key,
    clean_hash, clean_name, clean_email, p_token_expires_at, caller_id
  ) returning * into saved;

  update public.quotes quote
  set status = 'sent'
  where quote.business_id = p_business_id and quote.id = target.quote_id;
  update public.jobs job
  set status = 'quoted'
  where job.business_id = p_business_id and job.id = target.job_id and job.status = 'quoting';

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'quote.response_link_created', 'quote', target.quote_id::text,
    pg_catalog.jsonb_build_object(
      'quote_version_id', p_quote_version_id,
      'response_token_id', saved.id,
      'recipient_email', clean_email,
      'expires_at', saved.expires_at
    )
  );

  return pg_catalog.jsonb_build_object(
    'tokenId', saved.id,
    'quoteId', saved.quote_id,
    'quoteVersionId', saved.quote_version_id,
    'recipientName', saved.recipient_name,
    'recipientEmail', saved.recipient_email,
    'expiresAt', saved.expires_at,
    'active', true
  );
end;
$$;

create or replace function public.service_get_customer_quote_response_by_token(
  p_token_hash text,
  p_request_ip_hash text,
  p_user_agent text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_hash text := pg_catalog.lower(pg_catalog.btrim(p_token_hash));
  clean_agent text := nullif(pg_catalog.left(pg_catalog.btrim(p_user_agent), 500), '');
  resolved record;
  first_view boolean;
  bundle jsonb;
  responses jsonb;
begin
  if clean_hash !~ '^[0-9a-f]{64}$'
    or p_request_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'Customer quote link is unavailable';
  end if;

  select token.id as token_id, token.business_id, token.quote_id,
         token.quote_version_id, token.expires_at, token.first_viewed_at,
         token.consumed_at, token.revoked_at, token.recipient_name,
         token.recipient_email, quote.status as quote_status,
         quote.current_version_number, version.version_number,
         version.valid_until,
         terminal.id as terminal_response_id
  into resolved
  from public.quote_customer_response_tokens token
  join public.quotes quote
    on quote.business_id = token.business_id and quote.id = token.quote_id
  join public.quote_versions version
    on version.business_id = token.business_id and version.id = token.quote_version_id
  left join public.quote_customer_responses terminal
    on terminal.business_id = token.business_id and terminal.token_id = token.id
    and terminal.response_type in ('accept', 'decline')
  where token.token_hash = clean_hash
  for update of token;

  if not found or resolved.revoked_at is not null
    or resolved.expires_at <= pg_catalog.now()
    or (resolved.valid_until is not null and resolved.valid_until < current_date)
    or (
      resolved.terminal_response_id is null
      and (
        resolved.consumed_at is not null
        or resolved.quote_status <> 'sent'
        or resolved.current_version_number <> resolved.version_number
      )
    ) then
    raise exception using errcode = '42501', message = 'Customer quote link is unavailable';
  end if;

  first_view := resolved.first_viewed_at is null;
  update public.quote_customer_response_tokens
  set first_viewed_at = coalesce(first_viewed_at, pg_catalog.now()),
      last_viewed_at = pg_catalog.now(),
      view_count = view_count + 1
  where id = resolved.token_id;

  if first_view then
    insert into public.business_audit_events (
      business_id, actor_user_id, action, entity_type, entity_id, event_data
    ) values (
      resolved.business_id, null, 'quote.response_link_viewed', 'quote', resolved.quote_id::text,
      pg_catalog.jsonb_build_object(
        'quote_version_id', resolved.quote_version_id,
        'response_token_id', resolved.token_id,
        'request_ip_hash', p_request_ip_hash,
        'user_agent', clean_agent
      )
    );
  end if;

  bundle := private.build_public_customer_quote_bundle(
    resolved.business_id,
    resolved.quote_version_id
  );
  if bundle is null then
    raise exception using errcode = '42501', message = 'Customer quote link is unavailable';
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'responseId', response.id,
    'responseType', response.response_type,
    'question', response.question_text,
    'recordedAt', response.recorded_at
  ) order by response.recorded_at), '[]'::jsonb)
  into responses
  from public.quote_customer_responses response
  where response.business_id = resolved.business_id
    and response.token_id = resolved.token_id;

  return pg_catalog.jsonb_build_object(
    'bundle', bundle,
    'recipientName', resolved.recipient_name,
    'recipientEmail', resolved.recipient_email,
    'expiresAt', resolved.expires_at,
    'firstViewed', first_view,
    'responses', responses
  );
end;
$$;

create or replace function public.service_respond_to_customer_quote_by_token(
  p_token_hash text,
  p_idempotency_key uuid,
  p_response_type text,
  p_responder_name text,
  p_responder_email text,
  p_question_text text,
  p_request_ip_hash text,
  p_user_agent text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_hash text := pg_catalog.lower(pg_catalog.btrim(p_token_hash));
  clean_type text := pg_catalog.lower(pg_catalog.btrim(p_response_type));
  clean_name text := pg_catalog.btrim(p_responder_name);
  clean_email text := pg_catalog.lower(pg_catalog.btrim(p_responder_email));
  clean_question text := nullif(pg_catalog.btrim(p_question_text), '');
  clean_agent text := nullif(pg_catalog.left(pg_catalog.btrim(p_user_agent), 500), '');
  resolved record;
  existing public.quote_customer_responses%rowtype;
  terminal public.quote_customer_responses%rowtype;
  response_id uuid := extensions.gen_random_uuid();
  acceptance_id uuid;
  recorded_at_value timestamptz := pg_catalog.now();
begin
  if clean_hash !~ '^[0-9a-f]{64}$'
    or clean_type not in ('accept', 'decline', 'question')
    or char_length(clean_name) not between 2 and 160
    or clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or p_request_ip_hash !~ '^[0-9a-f]{64}$'
    or (clean_type = 'question' and (
      clean_question is null or char_length(clean_question) not between 2 and 2000
    ))
    or (clean_type <> 'question' and clean_question is not null) then
    raise exception using errcode = '42501', message = 'Customer quote response is unavailable';
  end if;

  select token.id as token_id, token.business_id, token.quote_id,
         token.quote_version_id, token.expires_at, token.consumed_at,
         token.revoked_at, token.recipient_email,
         quote.status as quote_status, quote.current_version_number,
         quote.job_id, version.version_number, version.valid_until
  into resolved
  from public.quote_customer_response_tokens token
  join public.quotes quote
    on quote.business_id = token.business_id and quote.id = token.quote_id
  join public.quote_versions version
    on version.business_id = token.business_id and version.id = token.quote_version_id
  where token.token_hash = clean_hash
  for update of token, quote;

  if not found or resolved.revoked_at is not null
    or resolved.expires_at <= pg_catalog.now()
    or clean_email <> resolved.recipient_email
    or (resolved.valid_until is not null and resolved.valid_until < current_date) then
    raise exception using errcode = '42501', message = 'Customer quote response is unavailable';
  end if;

  select response.* into terminal
  from public.quote_customer_responses response
  where response.business_id = resolved.business_id
    and response.token_id = resolved.token_id
    and response.response_type in ('accept', 'decline');
  if found then
    if terminal.response_type = clean_type
      and terminal.responder_name = clean_name
      and terminal.responder_email = clean_email
      and coalesce(terminal.question_text, '') = coalesce(clean_question, '') then
      return pg_catalog.jsonb_build_object(
        'responseId', terminal.id,
        'responseType', terminal.response_type,
        'quoteVersionId', terminal.quote_version_id,
        'acceptanceId', terminal.acceptance_id,
        'recordedAt', terminal.recorded_at,
        'duplicate', true
      );
    end if;
    raise exception using errcode = '42501', message = 'Customer quote response is unavailable';
  end if;

  select response.* into existing
  from public.quote_customer_responses response
  where response.business_id = resolved.business_id
    and response.token_id = resolved.token_id
    and response.request_idempotency_key = p_idempotency_key;
  if found then
    if existing.response_type <> clean_type
      or existing.responder_name <> clean_name
      or existing.responder_email <> clean_email
      or coalesce(existing.question_text, '') <> coalesce(clean_question, '') then
      raise exception using errcode = '22023', message = 'Idempotency key does not match this response';
    end if;
    return pg_catalog.jsonb_build_object(
      'responseId', existing.id,
      'responseType', existing.response_type,
      'quoteVersionId', existing.quote_version_id,
      'acceptanceId', existing.acceptance_id,
      'recordedAt', existing.recorded_at,
      'duplicate', true
    );
  end if;

  if resolved.consumed_at is not null
    or resolved.quote_status <> 'sent'
    or resolved.current_version_number <> resolved.version_number then
    raise exception using errcode = '42501', message = 'Customer quote response is unavailable';
  end if;

  if clean_type = 'accept' then
    acceptance_id := extensions.gen_random_uuid();
    insert into public.quote_acceptances (
      id, business_id, quote_id, quote_version_id,
      accepted_by_name, accepted_by_email, acceptance_method,
      recorded_by_user_id, accepted_at
    ) values (
      acceptance_id, resolved.business_id, resolved.quote_id, resolved.quote_version_id,
      clean_name, clean_email, 'customer_link', null, recorded_at_value
    );
  end if;

  insert into public.quote_customer_responses (
    id, business_id, quote_id, quote_version_id, token_id, response_type,
    responder_name, responder_email, question_text, acceptance_id,
    request_idempotency_key, request_ip_hash, user_agent, recorded_at
  ) values (
    response_id, resolved.business_id, resolved.quote_id, resolved.quote_version_id,
    resolved.token_id, clean_type, clean_name, clean_email, clean_question,
    acceptance_id, p_idempotency_key, p_request_ip_hash, clean_agent, recorded_at_value
  );

  if clean_type = 'accept' then
    update public.quotes
    set status = 'accepted', accepted_at = recorded_at_value
    where business_id = resolved.business_id and id = resolved.quote_id;
    update public.jobs
    set status = 'accepted'
    where business_id = resolved.business_id and id = resolved.job_id;
  elsif clean_type = 'decline' then
    update public.quotes
    set status = 'declined'
    where business_id = resolved.business_id and id = resolved.quote_id;
  end if;

  if clean_type in ('accept', 'decline') then
    update public.quote_customer_response_tokens
    set consumed_at = recorded_at_value
    where id = resolved.token_id;
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    resolved.business_id, null, 'quote.response.' || clean_type,
    'quote_customer_response', response_id::text,
    pg_catalog.jsonb_build_object(
      'quote_id', resolved.quote_id,
      'quote_version_id', resolved.quote_version_id,
      'response_token_id', resolved.token_id,
      'acceptance_id', acceptance_id,
      'request_ip_hash', p_request_ip_hash
    )
  );

  return pg_catalog.jsonb_build_object(
    'responseId', response_id,
    'responseType', clean_type,
    'quoteVersionId', resolved.quote_version_id,
    'acceptanceId', acceptance_id,
    'recordedAt', recorded_at_value,
    'duplicate', false
  );
end;
$$;

create or replace function public.api_list_quote_customer_responses(
  p_business_id uuid,
  p_quote_id uuid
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
  if not exists (
    select 1 from public.quotes quote
    where quote.business_id = p_business_id and quote.id = p_quote_id
  ) then
    raise exception using errcode = '42501', message = 'Quote is unavailable';
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'responseId', response.id,
    'responseType', response.response_type,
    'quoteVersionId', response.quote_version_id,
    'versionNumber', version.version_number,
    'responderName', response.responder_name,
    'responderEmail', response.responder_email,
    'question', response.question_text,
    'acceptanceId', response.acceptance_id,
    'recordedAt', response.recorded_at
  ) order by response.recorded_at desc, response.id), '[]'::jsonb)
  into result
  from public.quote_customer_responses response
  join public.quote_versions version
    on version.business_id = response.business_id and version.id = response.quote_version_id
  where response.business_id = p_business_id
    and response.quote_id = p_quote_id;
  return result;
end;
$$;

revoke all on function private.prevent_customer_response_mutation()
  from public, anon, authenticated, service_role;
revoke all on function private.build_public_customer_quote_bundle(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.api_prepare_customer_response_link(
  uuid, uuid, uuid, uuid, text, timestamptz, text, text
) from public, anon, authenticated, service_role;
revoke all on function public.service_get_customer_quote_response_by_token(text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.service_respond_to_customer_quote_by_token(
  text, uuid, text, text, text, text, text, text
) from public, anon, authenticated, service_role;
revoke all on function public.api_list_quote_customer_responses(uuid, uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.api_prepare_customer_response_link(
  uuid, uuid, uuid, uuid, text, timestamptz, text, text
) to authenticated;
grant execute on function public.service_get_customer_quote_response_by_token(text, text, text)
  to service_role;
grant execute on function public.service_respond_to_customer_quote_by_token(
  text, uuid, text, text, text, text, text, text
) to service_role;
grant execute on function public.api_list_quote_customer_responses(uuid, uuid)
  to authenticated;
