-- Stage 19: Xero OAuth connection, safe status/configuration, and idempotent
-- contact + draft invoice sync. QuickQuote remains authoritative.

create table public.xero_oauth_states (
  state_hash text primary key check (state_hash ~ '^[0-9a-f]{64}$'),
  business_id uuid not null references public.businesses(id) on delete restrict,
  created_by_user_id uuid not null,
  redirect_uri text not null check (redirect_uri ~ '^https://[^[:space:]]+$' and char_length(redirect_uri) <= 500),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, state_hash),
  check (expires_at > created_at and expires_at <= created_at + interval '15 minutes')
);

create index xero_oauth_states_expiry_idx on public.xero_oauth_states (expires_at);

create table public.xero_connections (
  business_id uuid primary key references public.businesses(id) on delete restrict,
  xero_tenant_id uuid unique,
  tenant_name text check (tenant_name is null or char_length(pg_catalog.btrim(tenant_name)) between 2 and 200),
  tenant_type text check (tenant_type is null or char_length(pg_catalog.btrim(tenant_type)) between 2 and 40),
  status text not null default 'disconnected' check (status in ('connected', 'reconnect_required', 'disconnected')),
  granted_scopes text[] not null default '{}'::text[] check (pg_catalog.cardinality(granted_scopes) <= 30),
  encrypted_access_token text,
  encrypted_refresh_token text,
  access_token_expires_at timestamptz,
  token_version integer not null default 0 check (token_version >= 0),
  connected_by_user_id uuid,
  connected_at timestamptz,
  sync_lease_job_id uuid,
  sync_lease_until timestamptz,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z0-9_]{3,80}$'),
  last_error_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'connected' and xero_tenant_id is not null and tenant_name is not null
      and encrypted_access_token is not null and encrypted_refresh_token is not null
      and access_token_expires_at is not null and connected_by_user_id is not null and connected_at is not null)
    or
    (status <> 'connected' and encrypted_access_token is null and encrypted_refresh_token is null and access_token_expires_at is null)
  ),
  check ((sync_lease_job_id is null) = (sync_lease_until is null))
);

create table public.xero_accounting_settings (
  business_id uuid primary key references public.businesses(id) on delete restrict,
  revenue_account_code text not null default '200' check (revenue_account_code ~ '^[A-Za-z0-9.-]{1,20}$'),
  gst_tax_type text not null default 'OUTPUT' check (gst_tax_type ~ '^[A-Z0-9_]{2,50}$'),
  gst_free_tax_type text not null default 'EXEMPTOUTPUT' check (gst_free_tax_type ~ '^[A-Z0-9_]{2,50}$'),
  invoice_due_days integer not null default 7 check (invoice_due_days between 0 and 365),
  updated_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.xero_contact_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  customer_id uuid not null,
  xero_tenant_id uuid not null,
  xero_contact_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, customer_id),
  unique (xero_tenant_id, xero_contact_id),
  foreign key (business_id, customer_id) references public.customers(business_id, id) on delete restrict
);

create table public.xero_invoice_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_version_id uuid not null,
  xero_tenant_id uuid not null,
  xero_invoice_id uuid not null,
  xero_invoice_number text check (xero_invoice_number is null or char_length(xero_invoice_number) between 1 and 100),
  xero_status text not null check (xero_status = 'DRAFT'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, quote_version_id),
  unique (xero_tenant_id, xero_invoice_id),
  foreign key (business_id, quote_version_id) references public.quote_versions(business_id, id) on delete restrict
);

create table public.xero_sync_jobs (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_version_id uuid not null,
  request_idempotency_key uuid not null,
  contact_idempotency_key text not null check (char_length(contact_idempotency_key) between 20 and 120),
  invoice_idempotency_key text not null check (char_length(invoice_idempotency_key) between 20 and 120),
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'failed')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 100),
  error_code text check (error_code is null or error_code ~ '^[A-Z0-9_]{3,80}$'),
  retry_after timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, quote_version_id),
  unique (business_id, request_idempotency_key),
  foreign key (business_id, quote_version_id) references public.quote_versions(business_id, id) on delete restrict,
  check ((status = 'succeeded') = (completed_at is not null)),
  check (status = 'running' or started_at is null or attempt_count > 0)
);

create index xero_sync_jobs_business_status_retry_idx on public.xero_sync_jobs (business_id, status, retry_after, created_at);

alter table public.xero_oauth_states enable row level security;
alter table public.xero_oauth_states force row level security;
alter table public.xero_connections enable row level security;
alter table public.xero_connections force row level security;
alter table public.xero_accounting_settings enable row level security;
alter table public.xero_accounting_settings force row level security;
alter table public.xero_contact_links enable row level security;
alter table public.xero_contact_links force row level security;
alter table public.xero_invoice_links enable row level security;
alter table public.xero_invoice_links force row level security;
alter table public.xero_sync_jobs enable row level security;
alter table public.xero_sync_jobs force row level security;

create policy xero_settings_select_manager on public.xero_accounting_settings for select to authenticated
using ((select private.has_business_role(business_id, array['owner', 'admin']::text[])));
create policy xero_contact_links_select_manager on public.xero_contact_links for select to authenticated
using ((select private.has_business_role(business_id, array['owner', 'admin']::text[])));
create policy xero_invoice_links_select_manager on public.xero_invoice_links for select to authenticated
using ((select private.has_business_role(business_id, array['owner', 'admin']::text[])));
create policy xero_sync_jobs_select_manager on public.xero_sync_jobs for select to authenticated
using ((select private.has_business_role(business_id, array['owner', 'admin']::text[])));

revoke all on table public.xero_oauth_states, public.xero_connections,
  public.xero_accounting_settings, public.xero_contact_links,
  public.xero_invoice_links, public.xero_sync_jobs
from public, anon, authenticated, service_role;
grant select on table public.xero_accounting_settings, public.xero_contact_links,
  public.xero_invoice_links, public.xero_sync_jobs to authenticated;
grant select, insert, update, delete on table public.xero_oauth_states, public.xero_connections,
  public.xero_accounting_settings, public.xero_contact_links,
  public.xero_invoice_links, public.xero_sync_jobs to service_role;

create trigger xero_connections_set_updated_at before update on public.xero_connections
for each row execute function private.set_updated_at();
create trigger xero_settings_set_updated_at before update on public.xero_accounting_settings
for each row execute function private.set_updated_at();
create trigger xero_contact_links_set_updated_at before update on public.xero_contact_links
for each row execute function private.set_updated_at();
create trigger xero_invoice_links_set_updated_at before update on public.xero_invoice_links
for each row execute function private.set_updated_at();
create trigger xero_sync_jobs_set_updated_at before update on public.xero_sync_jobs
for each row execute function private.set_updated_at();

create or replace function public.api_prepare_xero_oauth(
  p_business_id uuid, p_state_hash text, p_redirect_uri text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.has_business_role(p_business_id,array['owner']) then raise exception using errcode='42501',message='Owner access is required'; end if;
  if p_state_hash !~ '^[0-9a-f]{64}$' or p_redirect_uri !~ '^https://[^[:space:]]+$' or char_length(p_redirect_uri)>500 then
    raise exception using errcode='22023',message='Xero authorization request is invalid';
  end if;
  delete from public.xero_oauth_states state where state.expires_at < pg_catalog.now() - interval '1 hour';
  insert into public.xero_oauth_states(state_hash,business_id,created_by_user_id,redirect_uri,expires_at)
  values(p_state_hash,p_business_id,caller_id,p_redirect_uri,pg_catalog.now()+interval '10 minutes');
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values(p_business_id,caller_id,'xero.oauth.started','xero_connection',p_business_id::text,'{}'::jsonb);
  return pg_catalog.jsonb_build_object('expiresAt',pg_catalog.now()+interval '10 minutes');
end; $$;

create or replace function public.service_claim_xero_oauth_state(p_state_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare state_record record;
begin
  update public.xero_oauth_states state set used_at=pg_catalog.now()
  where state.state_hash=p_state_hash and state.used_at is null and state.expires_at>pg_catalog.now()
  returning state.* into state_record;
  if state_record.state_hash is null then raise exception using errcode='55000',message='Xero authorization state is invalid or expired'; end if;
  return pg_catalog.jsonb_build_object('businessId',state_record.business_id,'userId',state_record.created_by_user_id,'redirectUri',state_record.redirect_uri);
end; $$;

create or replace function public.service_store_xero_connection(
  p_business_id uuid, p_connected_by_user_id uuid, p_xero_tenant_id uuid,
  p_tenant_name text, p_tenant_type text, p_granted_scopes text[],
  p_encrypted_access_token text, p_encrypted_refresh_token text,
  p_access_token_expires_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare previous_tenant uuid;
begin
  if p_business_id is null or p_connected_by_user_id is null or p_xero_tenant_id is null
    or char_length(pg_catalog.btrim(p_tenant_name)) not between 2 and 200
    or char_length(pg_catalog.btrim(p_tenant_type)) not between 2 and 40
    or not (p_granted_scopes @> array['offline_access','accounting.contacts','accounting.invoices']::text[])
    or char_length(p_encrypted_access_token) not between 30 and 12000
    or char_length(p_encrypted_refresh_token) not between 30 and 12000
    or p_access_token_expires_at <= pg_catalog.now() then
    raise exception using errcode='22023',message='Xero connection is invalid';
  end if;
  if exists(select 1 from public.xero_connections connection where connection.xero_tenant_id=p_xero_tenant_id and connection.business_id<>p_business_id) then
    raise exception using errcode='23505',message='Xero organisation is already connected to another business';
  end if;
  select connection.xero_tenant_id into previous_tenant from public.xero_connections connection where connection.business_id=p_business_id for update;
  if previous_tenant is not null and previous_tenant<>p_xero_tenant_id then
    delete from public.xero_contact_links link where link.business_id=p_business_id;
    delete from public.xero_invoice_links link where link.business_id=p_business_id;
    update public.xero_sync_jobs job set status='pending',attempt_count=0,error_code=null,retry_after=null,started_at=null,completed_at=null
    where job.business_id=p_business_id;
  end if;
  insert into public.xero_connections(
    business_id,xero_tenant_id,tenant_name,tenant_type,status,granted_scopes,
    encrypted_access_token,encrypted_refresh_token,access_token_expires_at,
    token_version,connected_by_user_id,connected_at,last_error_code,last_error_at
  ) values(
    p_business_id,p_xero_tenant_id,pg_catalog.btrim(p_tenant_name),pg_catalog.btrim(p_tenant_type),'connected',p_granted_scopes,
    p_encrypted_access_token,p_encrypted_refresh_token,p_access_token_expires_at,
    1,p_connected_by_user_id,pg_catalog.now(),null,null
  ) on conflict(business_id) do update set
    xero_tenant_id=excluded.xero_tenant_id,tenant_name=excluded.tenant_name,tenant_type=excluded.tenant_type,
    status='connected',granted_scopes=excluded.granted_scopes,
    encrypted_access_token=excluded.encrypted_access_token,encrypted_refresh_token=excluded.encrypted_refresh_token,
    access_token_expires_at=excluded.access_token_expires_at,token_version=public.xero_connections.token_version+1,
    connected_by_user_id=excluded.connected_by_user_id,connected_at=pg_catalog.now(),
    sync_lease_job_id=null,sync_lease_until=null,last_error_code=null,last_error_at=null;
  insert into public.xero_accounting_settings(business_id,updated_by_user_id)
  values(p_business_id,p_connected_by_user_id) on conflict(business_id) do nothing;
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values(p_business_id,p_connected_by_user_id,'xero.connected','xero_connection',p_business_id::text,
    pg_catalog.jsonb_build_object('tenantId',p_xero_tenant_id,'tenantName',pg_catalog.btrim(p_tenant_name)));
  return pg_catalog.jsonb_build_object('businessId',p_business_id,'tenantId',p_xero_tenant_id,'tenantName',pg_catalog.btrim(p_tenant_name),'status','connected');
end; $$;

create or replace function public.api_get_xero_status(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare caller_id uuid:=auth.uid(); result jsonb;
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.has_business_role(p_business_id,array['owner','admin']) then raise exception using errcode='42501',message='Accounting access is required'; end if;
  select pg_catalog.jsonb_build_object(
    'status',coalesce(connection.status,'disconnected'),'tenantId',connection.xero_tenant_id,
    'tenantName',connection.tenant_name,'connectedAt',connection.connected_at,
    'lastErrorCode',connection.last_error_code,'lastErrorAt',connection.last_error_at,
    'settings',case when settings.business_id is null then null else pg_catalog.jsonb_build_object(
      'revenueAccountCode',settings.revenue_account_code,'gstTaxType',settings.gst_tax_type,
      'gstFreeTaxType',settings.gst_free_tax_type,'invoiceDueDays',settings.invoice_due_days) end)
  into result from (select p_business_id as business_id) requested
  left join public.xero_connections connection on connection.business_id=requested.business_id
  left join public.xero_accounting_settings settings on settings.business_id=requested.business_id;
  return result;
end; $$;

create or replace function public.api_save_xero_settings(
  p_business_id uuid,p_revenue_account_code text,p_gst_tax_type text,p_gst_free_tax_type text,p_invoice_due_days integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller_id uuid:=auth.uid();
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.has_business_role(p_business_id,array['owner']) then raise exception using errcode='42501',message='Owner access is required'; end if;
  if p_revenue_account_code !~ '^[A-Za-z0-9.-]{1,20}$' or p_gst_tax_type !~ '^[A-Z0-9_]{2,50}$'
    or p_gst_free_tax_type !~ '^[A-Z0-9_]{2,50}$' or p_invoice_due_days not between 0 and 365 then
    raise exception using errcode='22023',message='Xero accounting settings are invalid';
  end if;
  insert into public.xero_accounting_settings(business_id,revenue_account_code,gst_tax_type,gst_free_tax_type,invoice_due_days,updated_by_user_id)
  values(p_business_id,p_revenue_account_code,p_gst_tax_type,p_gst_free_tax_type,p_invoice_due_days,caller_id)
  on conflict(business_id) do update set revenue_account_code=excluded.revenue_account_code,gst_tax_type=excluded.gst_tax_type,
    gst_free_tax_type=excluded.gst_free_tax_type,invoice_due_days=excluded.invoice_due_days,updated_by_user_id=caller_id;
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values(p_business_id,caller_id,'xero.settings.updated','xero_connection',p_business_id::text,
    pg_catalog.jsonb_build_object('revenueAccountCode',p_revenue_account_code,'gstTaxType',p_gst_tax_type,'gstFreeTaxType',p_gst_free_tax_type,'invoiceDueDays',p_invoice_due_days));
  return public.api_get_xero_status(p_business_id);
end; $$;

create or replace function public.api_disconnect_xero(p_business_id uuid,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller_id uuid:=auth.uid();
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.has_business_role(p_business_id,array['owner']) then raise exception using errcode='42501',message='Owner access is required'; end if;
  if not coalesce(p_confirmed,false) then raise exception using errcode='22023',message='Disconnect confirmation is required'; end if;
  update public.xero_connections connection set status='disconnected',encrypted_access_token=null,encrypted_refresh_token=null,
    access_token_expires_at=null,sync_lease_job_id=null,sync_lease_until=null
  where connection.business_id=p_business_id;
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values(p_business_id,caller_id,'xero.disconnected','xero_connection',p_business_id::text,'{}'::jsonb);
  return pg_catalog.jsonb_build_object('status','disconnected');
end; $$;

create or replace function public.api_list_xero_sync_candidates(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare caller_id uuid:=auth.uid(); result jsonb;
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.has_business_role(p_business_id,array['owner','admin']) then raise exception using errcode='42501',message='Accounting access is required'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'quoteVersionId',version.id,'quoteNumber',quote.quote_number,'versionNumber',version.version_number,
    'customerName',customer.display_name,'jobLabel',job.label,'acceptedAt',acceptance.accepted_at,
    'totalCentsIncGst',snapshot.total_cents_inc_gst,'syncStatus',coalesce(sync.status,'ready'),
    'errorCode',sync.error_code,'retryAfter',sync.retry_after,'xeroInvoiceId',invoice.xero_invoice_id,
    'xeroInvoiceNumber',invoice.xero_invoice_number) order by acceptance.accepted_at desc),'[]'::jsonb)
  into result from public.quote_acceptances acceptance
  join public.quote_versions version on version.business_id=acceptance.business_id and version.id=acceptance.quote_version_id
  join public.quotes quote on quote.business_id=version.business_id and quote.id=version.quote_id
  join public.jobs job on job.business_id=quote.business_id and job.id=quote.job_id
  join public.customers customer on customer.business_id=job.business_id and customer.id=job.customer_id
  join public.pricing_calculation_snapshots snapshot on snapshot.business_id=version.business_id and snapshot.id=version.pricing_calculation_snapshot_id
  left join public.xero_sync_jobs sync on sync.business_id=version.business_id and sync.quote_version_id=version.id
  left join public.xero_invoice_links invoice on invoice.business_id=version.business_id and invoice.quote_version_id=version.id
  where acceptance.business_id=p_business_id;
  return result;
end; $$;

create or replace function public.api_prepare_xero_sync(
  p_business_id uuid,p_quote_version_id uuid,p_job_id uuid,p_idempotency_key uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller_id uuid:=auth.uid(); customer_id uuid; job_record record;
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.has_business_role(p_business_id,array['owner','admin']) then raise exception using errcode='42501',message='Accounting access is required'; end if;
  if p_job_id is null or p_idempotency_key is null then raise exception using errcode='22023',message='Xero sync request is invalid'; end if;
  if not exists(select 1 from public.xero_connections connection where connection.business_id=p_business_id and connection.status='connected') then
    raise exception using errcode='55000',message='Xero connection is unavailable';
  end if;
  select job.customer_id into customer_id from public.quote_acceptances acceptance
  join public.quote_versions version on version.business_id=acceptance.business_id and version.id=acceptance.quote_version_id
  join public.quotes quote on quote.business_id=version.business_id and quote.id=version.quote_id and quote.status='accepted'
  join public.jobs job on job.business_id=quote.business_id and job.id=quote.job_id
  where acceptance.business_id=p_business_id and acceptance.quote_version_id=p_quote_version_id;
  if customer_id is null then raise exception using errcode='55000',message='Only the accepted quote version can be synced'; end if;
  insert into public.xero_sync_jobs(id,business_id,quote_version_id,request_idempotency_key,
    contact_idempotency_key,invoice_idempotency_key,created_by_user_id)
  values(p_job_id,p_business_id,p_quote_version_id,p_idempotency_key,
    'quickquote:contact:'||customer_id::text,'quickquote:invoice:'||p_quote_version_id::text,caller_id)
  on conflict(business_id,quote_version_id) do nothing;
  select sync.* into job_record from public.xero_sync_jobs sync where sync.business_id=p_business_id and sync.quote_version_id=p_quote_version_id;
  return pg_catalog.jsonb_build_object('jobId',job_record.id,'quoteVersionId',job_record.quote_version_id,
    'status',job_record.status,'attemptCount',job_record.attempt_count,'errorCode',job_record.error_code,
    'retryAfter',job_record.retry_after);
end; $$;

create or replace function public.service_claim_xero_sync(p_business_id uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare job_record record; connection_record record; settings_record record; accepted_at timestamptz; bundle jsonb; existing_contact_id uuid;
begin
  select sync.* into job_record from public.xero_sync_jobs sync where sync.business_id=p_business_id and sync.id=p_job_id for update;
  if job_record.id is null or job_record.status not in ('pending','failed') or (job_record.retry_after is not null and job_record.retry_after>pg_catalog.now()) then
    raise exception using errcode='55000',message='Xero sync job is unavailable';
  end if;
  select connection.* into connection_record from public.xero_connections connection where connection.business_id=p_business_id for update;
  if connection_record.status<>'connected' then raise exception using errcode='55000',message='Xero reconnection is required'; end if;
  if connection_record.sync_lease_until is not null and connection_record.sync_lease_until>pg_catalog.now() and connection_record.sync_lease_job_id<>p_job_id then
    raise exception using errcode='55000',message='Another Xero sync is running';
  end if;
  select settings.* into settings_record from public.xero_accounting_settings settings where settings.business_id=p_business_id;
  if settings_record.business_id is null then raise exception using errcode='55000',message='Xero settings are unavailable'; end if;
  select acceptance.accepted_at into accepted_at from public.quote_acceptances acceptance
  where acceptance.business_id=p_business_id and acceptance.quote_version_id=job_record.quote_version_id;
  if accepted_at is null then raise exception using errcode='55000',message='Accepted quote evidence is unavailable'; end if;
  bundle:=private.build_customer_quote_bundle(p_business_id,job_record.quote_version_id);
  select link.xero_contact_id into existing_contact_id from public.xero_contact_links link
  where link.business_id=p_business_id and link.customer_id=(bundle->'customer'->>'id')::uuid
    and link.xero_tenant_id=connection_record.xero_tenant_id;
  update public.xero_connections connection set sync_lease_job_id=p_job_id,sync_lease_until=pg_catalog.now()+interval '2 minutes'
  where connection.business_id=p_business_id;
  update public.xero_sync_jobs sync set status='running',attempt_count=attempt_count+1,started_at=pg_catalog.now(),error_code=null,retry_after=null
  where sync.business_id=p_business_id and sync.id=p_job_id;
  return pg_catalog.jsonb_build_object(
    'jobId',p_job_id,'businessId',p_business_id,'quoteVersionId',job_record.quote_version_id,
    'contactIdempotencyKey',job_record.contact_idempotency_key,'invoiceIdempotencyKey',job_record.invoice_idempotency_key,
    'tenantId',connection_record.xero_tenant_id,'encryptedAccessToken',connection_record.encrypted_access_token,
    'encryptedRefreshToken',connection_record.encrypted_refresh_token,'accessTokenExpiresAt',connection_record.access_token_expires_at,
    'tokenVersion',connection_record.token_version,'acceptedAt',accepted_at,
    'existingContactId',existing_contact_id,
    'settings',pg_catalog.jsonb_build_object('revenueAccountCode',settings_record.revenue_account_code,'gstTaxType',settings_record.gst_tax_type,
      'gstFreeTaxType',settings_record.gst_free_tax_type,'invoiceDueDays',settings_record.invoice_due_days),
    'bundle',bundle);
end; $$;

create or replace function public.service_update_xero_tokens(
  p_business_id uuid,p_job_id uuid,p_expected_token_version integer,
  p_encrypted_access_token text,p_encrypted_refresh_token text,p_access_token_expires_at timestamptz
)
returns integer language plpgsql security definer set search_path = '' as $$
declare next_version integer;
begin
  if char_length(p_encrypted_access_token) not between 30 and 12000 or char_length(p_encrypted_refresh_token) not between 30 and 12000
    or p_access_token_expires_at<=pg_catalog.now() then raise exception using errcode='22023',message='Refreshed Xero tokens are invalid'; end if;
  update public.xero_connections connection set encrypted_access_token=p_encrypted_access_token,
    encrypted_refresh_token=p_encrypted_refresh_token,access_token_expires_at=p_access_token_expires_at,token_version=token_version+1
  where connection.business_id=p_business_id and connection.sync_lease_job_id=p_job_id and connection.sync_lease_until>pg_catalog.now()
    and connection.token_version=p_expected_token_version returning token_version into next_version;
  if next_version is null then raise exception using errcode='55000',message='Xero token rotation is stale'; end if;
  return next_version;
end; $$;

create or replace function public.service_complete_xero_sync(
  p_business_id uuid,p_job_id uuid,p_xero_contact_id uuid,p_xero_invoice_id uuid,p_xero_invoice_number text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare job_record record; connection_record record; customer_id uuid;
begin
  select sync.* into job_record from public.xero_sync_jobs sync where sync.business_id=p_business_id and sync.id=p_job_id for update;
  select connection.* into connection_record from public.xero_connections connection where connection.business_id=p_business_id for update;
  if job_record.status<>'running' or connection_record.sync_lease_job_id<>p_job_id or connection_record.sync_lease_until<=pg_catalog.now()
    or p_xero_contact_id is null or p_xero_invoice_id is null or (p_xero_invoice_number is not null and char_length(p_xero_invoice_number)>100) then
    raise exception using errcode='55000',message='Xero sync completion is invalid';
  end if;
  select job.customer_id into customer_id from public.quote_versions version
  join public.quotes quote on quote.business_id=version.business_id and quote.id=version.quote_id
  join public.jobs job on job.business_id=quote.business_id and job.id=quote.job_id
  where version.business_id=p_business_id and version.id=job_record.quote_version_id;
  insert into public.xero_contact_links(business_id,customer_id,xero_tenant_id,xero_contact_id)
  values(p_business_id,customer_id,connection_record.xero_tenant_id,p_xero_contact_id)
  on conflict(business_id,customer_id) do update set xero_tenant_id=excluded.xero_tenant_id,xero_contact_id=excluded.xero_contact_id;
  insert into public.xero_invoice_links(business_id,quote_version_id,xero_tenant_id,xero_invoice_id,xero_invoice_number,xero_status)
  values(p_business_id,job_record.quote_version_id,connection_record.xero_tenant_id,p_xero_invoice_id,p_xero_invoice_number,'DRAFT')
  on conflict(business_id,quote_version_id) do update set xero_tenant_id=excluded.xero_tenant_id,xero_invoice_id=excluded.xero_invoice_id,
    xero_invoice_number=excluded.xero_invoice_number,xero_status='DRAFT';
  update public.xero_sync_jobs sync set status='succeeded',completed_at=pg_catalog.now(),error_code=null,retry_after=null
  where sync.business_id=p_business_id and sync.id=p_job_id;
  update public.xero_connections connection set sync_lease_job_id=null,sync_lease_until=null,last_error_code=null,last_error_at=null
  where connection.business_id=p_business_id;
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values(p_business_id,job_record.created_by_user_id,'xero.draft_invoice.synced','quote_version',job_record.quote_version_id::text,
    pg_catalog.jsonb_build_object('jobId',p_job_id,'xeroContactId',p_xero_contact_id,'xeroInvoiceId',p_xero_invoice_id,'xeroInvoiceNumber',p_xero_invoice_number));
  return pg_catalog.jsonb_build_object('jobId',p_job_id,'status','succeeded','xeroInvoiceId',p_xero_invoice_id,'xeroInvoiceNumber',p_xero_invoice_number);
end; $$;

create or replace function public.service_fail_xero_sync(
  p_business_id uuid,p_job_id uuid,p_error_code text,p_retry_after timestamptz,p_reconnect_required boolean
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_error_code !~ '^[A-Z0-9_]{3,80}$' or (p_retry_after is not null and p_retry_after>pg_catalog.now()+interval '1 day') then
    raise exception using errcode='22023',message='Xero failure evidence is invalid';
  end if;
  update public.xero_sync_jobs sync set status='failed',error_code=p_error_code,retry_after=p_retry_after,completed_at=null
  where sync.business_id=p_business_id and sync.id=p_job_id and sync.status='running';
  update public.xero_connections connection set
    status=case when p_reconnect_required then 'reconnect_required' else status end,
    encrypted_access_token=case when p_reconnect_required then null else encrypted_access_token end,
    encrypted_refresh_token=case when p_reconnect_required then null else encrypted_refresh_token end,
    access_token_expires_at=case when p_reconnect_required then null else access_token_expires_at end,
    sync_lease_job_id=null,sync_lease_until=null,last_error_code=p_error_code,last_error_at=pg_catalog.now()
  where connection.business_id=p_business_id and connection.sync_lease_job_id=p_job_id;
end; $$;

revoke all on function public.api_prepare_xero_oauth(uuid,text,text),public.api_get_xero_status(uuid),
  public.api_save_xero_settings(uuid,text,text,text,integer),public.api_disconnect_xero(uuid,boolean),
  public.api_list_xero_sync_candidates(uuid),public.api_prepare_xero_sync(uuid,uuid,uuid,uuid)
from public,anon,authenticated,service_role;
grant execute on function public.api_prepare_xero_oauth(uuid,text,text),public.api_get_xero_status(uuid),
  public.api_save_xero_settings(uuid,text,text,text,integer),public.api_disconnect_xero(uuid,boolean),
  public.api_list_xero_sync_candidates(uuid),public.api_prepare_xero_sync(uuid,uuid,uuid,uuid) to authenticated;

revoke all on function public.service_claim_xero_oauth_state(text),
  public.service_store_xero_connection(uuid,uuid,uuid,text,text,text[],text,text,timestamptz),
  public.service_claim_xero_sync(uuid,uuid),public.service_update_xero_tokens(uuid,uuid,integer,text,text,timestamptz),
  public.service_complete_xero_sync(uuid,uuid,uuid,uuid,text),public.service_fail_xero_sync(uuid,uuid,text,timestamptz,boolean)
from public,anon,authenticated,service_role;
grant execute on function public.service_claim_xero_oauth_state(text),
  public.service_store_xero_connection(uuid,uuid,uuid,text,text,text[],text,text,timestamptz),
  public.service_claim_xero_sync(uuid,uuid),public.service_update_xero_tokens(uuid,uuid,integer,text,text,timestamptz),
  public.service_complete_xero_sync(uuid,uuid,uuid,uuid,text),public.service_fail_xero_sync(uuid,uuid,text,timestamptz,boolean)
to service_role;
