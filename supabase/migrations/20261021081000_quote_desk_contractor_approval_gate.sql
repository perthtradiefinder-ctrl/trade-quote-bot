-- The Quote Guy pilot: additive, opt-in database-enforced contractor approval.
-- Existing QuickQuote businesses remain on legacy flows until explicitly enabled.
-- Enable before piloting externally; refuse customer delivery without version-bound signoff.

create table public.quote_delivery_controls (
  business_id uuid primary key references public.businesses(id) on delete restrict,
  require_contractor_approval boolean not null default true,
  enabled_by_user_id uuid not null,
  enabled_at timestamptz not null default now()
);
alter table public.quote_delivery_controls enable row level security;
alter table public.quote_delivery_controls force row level security;
revoke all on public.quote_delivery_controls from public, anon, authenticated;
grant select on public.quote_delivery_controls to authenticated;
create policy quote_delivery_controls_member_read
  on public.quote_delivery_controls for select to authenticated
  using (private.has_business_role(business_id, array['owner','admin','estimator']::text[]));

create table public.quote_contractor_approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  quote_id uuid not null,
  quote_version_id uuid not null,
  approved_by_user_id uuid not null,
  approved_name text not null check (char_length(pg_catalog.btrim(approved_name)) between 2 and 160),
  scope_confirmed boolean not null check (scope_confirmed),
  pricing_confirmed boolean not null check (pricing_confirmed),
  terms_confirmed boolean not null check (terms_confirmed),
  approved_at timestamptz not null default now(),
  unique (business_id, quote_version_id),
  foreign key (business_id, quote_id) references public.quotes(business_id,id) on delete restrict,
  foreign key (business_id, quote_version_id) references public.quote_versions(business_id,id) on delete restrict
);
create index quote_contractor_approvals_business_quote_idx
  on public.quote_contractor_approvals (business_id,quote_id,approved_at desc);
alter table public.quote_contractor_approvals enable row level security;
alter table public.quote_contractor_approvals force row level security;
revoke all on public.quote_contractor_approvals from public, anon, authenticated;
grant select on public.quote_contractor_approvals to authenticated;
create policy quote_contractor_approvals_member_read
  on public.quote_contractor_approvals for select to authenticated
  using (private.has_business_role(business_id, array['owner','admin','estimator']::text[]));

create or replace function public.api_enable_contractor_quote_gate(p_business_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare caller_id uuid := auth.uid();
begin
  if caller_id is null or not private.has_business_role(p_business_id,array['owner','admin']::text[]) then
    raise exception using errcode='42501', message='Quote gate management requires owner or admin';
  end if;
  insert into public.quote_delivery_controls (business_id,enabled_by_user_id)
  values (p_business_id,caller_id)
  on conflict (business_id) do update set
    require_contractor_approval = true,
    enabled_by_user_id = excluded.enabled_by_user_id,
    enabled_at = now();

  -- Invalidate previously generated unapproved customer links on activation.
  update public.quote_customer_response_tokens
  set revoked_at = now() where business_id = p_business_id and revoked_at is null and consumed_at is null;
  update public.quote_acceptance_tokens
  set revoked_at = now() where business_id = p_business_id and revoked_at is null and consumed_at is null;

  insert into public.business_audit_events (business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values (p_business_id,caller_id,'quote.contractor_gate_enabled','business',p_business_id::text,'{}'::jsonb);
  return jsonb_build_object('businessId',p_business_id,'enabled',true);
end;
$$;
revoke all on function public.api_enable_contractor_quote_gate(uuid) from public, anon;
grant execute on function public.api_enable_contractor_quote_gate(uuid) to authenticated;

create or replace function public.api_approve_contractor_quote(
  p_business_id uuid, p_quote_version_id uuid, p_approved_name text,
  p_scope_confirmed boolean, p_pricing_confirmed boolean, p_terms_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target record;
  saved public.quote_contractor_approvals%rowtype;
begin
  if caller_id is null or not private.has_business_role(p_business_id,array['owner','admin']::text[]) then
    raise exception using errcode='42501', message='Only an owner or admin may approve a contractor quote';
  end if;
  if p_scope_confirmed is distinct from true or p_pricing_confirmed is distinct from true
     or p_terms_confirmed is distinct from true
     or char_length(pg_catalog.btrim(coalesce(p_approved_name,''))) not between 2 and 160 then
    raise exception using errcode='22023', message='Approver name, scope, price and terms confirmation are all required';
  end if;
  if not exists(select 1 from public.quote_delivery_controls c
    where c.business_id=p_business_id and c.require_contractor_approval) then
    raise exception using errcode='55000', message='Enable the contractor quote approval gate before approving';
  end if;
  select q.id as quote_id, q.status, q.current_version_number, v.version_number, v.valid_until
  into target from public.quote_versions v
  join public.quotes q on q.business_id=v.business_id and q.id=v.quote_id
  where v.business_id=p_business_id and v.id=p_quote_version_id
  for update of q;

  if not found then
    raise exception using errcode='42501', message='Quote version unavailable';
  end if;
  if target.current_version_number <> target.version_number
     or target.status not in ('draft','sent')
     or (target.valid_until is not null and target.valid_until < current_date) then
    raise exception using errcode='55000', message='Only the current valid quote version can be approved';
  end if;
  -- A quote must have persisted deterministic pricing and a customer-safe PDF.
  if not exists (select 1 from public.quote_documents d where d.business_id=p_business_id
    and d.quote_version_id=p_quote_version_id) then
    raise exception using errcode='55000', message='Save the customer quote PDF before approval';
  end if;
  insert into public.quote_contractor_approvals (
    business_id,quote_id,quote_version_id,approved_by_user_id,approved_name,
    scope_confirmed,pricing_confirmed,terms_confirmed
  ) values (
    p_business_id,target.quote_id,p_quote_version_id,caller_id,pg_catalog.btrim(p_approved_name),
    true,true,true
  ) on conflict (business_id,quote_version_id) do nothing;
  select * into saved from public.quote_contractor_approvals
   where business_id=p_business_id and quote_version_id=p_quote_version_id;

  if saved.id is null then raise exception using errcode='55000',message='Approval could not be recorded'; end if;
  if saved.approved_by_user_id=caller_id then
    insert into public.business_audit_events
      (business_id,actor_user_id,action,entity_type,entity_id,event_data)
    values (p_business_id,caller_id,'quote.contractor_approved','quote',target.quote_id::text,
      jsonb_build_object('version_id',p_quote_version_id,'approval_id',saved.id));
  end if;

  return jsonb_build_object('approvalId',saved.id,'quoteId',saved.quote_id,
    'quoteVersionId',saved.quote_version_id,'approvedName',saved.approved_name,
    'approvedAt',saved.approved_at,'approvedByUserId',saved.approved_by_user_id);
end;
$$;
revoke all on function public.api_approve_contractor_quote(uuid,uuid,text,boolean,boolean,boolean) from public, anon;
grant execute on function public.api_approve_contractor_quote(uuid,uuid,text,boolean,boolean,boolean) to authenticated;

-- Prevent accidental or malicious sharing through legacy RPCs after a business
-- has explicitly enrolled. Because the check is a trigger, direct caller access
-- to older service functions cannot bypass it.
create or replace function private.require_contractor_quote_approval()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if exists(select 1 from public.quote_delivery_controls c where
     c.business_id=new.business_id and c.require_contractor_approval) then
    if not exists(
      select 1 from public.quote_contractor_approvals a
      join public.quote_versions v on v.business_id=a.business_id and v.id=a.quote_version_id
      join public.quotes q on q.business_id=v.business_id and q.id=v.quote_id
      where a.business_id=new.business_id
        and a.quote_id=new.quote_id
        and a.quote_version_id=new.quote_version_id
        and q.current_version_number=v.version_number
        and q.status in ('draft','sent')
    ) then
      raise exception using errcode='42501',
        message='Contractor approval of the current quote version is required before customer delivery';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.require_contractor_quote_approval() from public, anon, authenticated;

create trigger gate_contractor_approval_on_response_link
  before insert on public.quote_customer_response_tokens
  for each row execute function private.require_contractor_quote_approval();
create trigger gate_contractor_approval_on_legacy_acceptance_link
  before insert on public.quote_acceptance_tokens
  for each row execute function private.require_contractor_quote_approval();
create trigger gate_contractor_approval_on_email_delivery
  before insert on public.quote_email_deliveries
  for each row execute function private.require_contractor_quote_approval();

-- Also prohibit completing an earlier prepared email delivery after protection
-- is enabled, unless the immutable version has been approved.
create trigger gate_contractor_approval_on_email_completion
  before update on public.quote_email_deliveries
  for each row when (new.status = 'sent')
  execute function private.require_contractor_quote_approval();
