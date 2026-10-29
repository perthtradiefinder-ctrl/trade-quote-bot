-- Explicit manual handoff evidence: preparing a response link alone is not proof of sending.
create table public.quote_manual_handoffs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  quote_id uuid not null,
  quote_version_id uuid not null,
  response_token_id uuid not null,
  channel text not null check (channel in ('email','sms','messaging','in_person')),
  recorded_by_user_id uuid not null,
  recorded_at timestamptz not null default now(),
  unique (business_id,response_token_id),
  foreign key (business_id,quote_id) references public.quotes(business_id,id) on delete restrict,
  foreign key (business_id,quote_version_id) references public.quote_versions(business_id,id) on delete restrict,
  foreign key (business_id,response_token_id) references public.quote_customer_response_tokens(business_id,id) on delete restrict
);
create index quote_manual_handoffs_business_quote_time
 on public.quote_manual_handoffs (business_id,quote_id,recorded_at desc);
alter table public.quote_manual_handoffs enable row level security;
alter table public.quote_manual_handoffs force row level security;
revoke all on public.quote_manual_handoffs from public,anon,authenticated;
grant select on public.quote_manual_handoffs to authenticated;
create policy quote_manual_handoffs_member_read
  on public.quote_manual_handoffs for select to authenticated
  using (private.has_business_role(business_id,array['owner','admin','estimator']::text[]));

create or replace function public.api_record_manual_quote_handoff(
 p_business_id uuid,p_response_token_id uuid,p_channel text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 caller_id uuid:=auth.uid();
 token_record public.quote_customer_response_tokens%rowtype;
 saved public.quote_manual_handoffs%rowtype;
 was_created boolean := false;
begin
 if caller_id is null or not private.has_business_role(p_business_id,array['owner','admin','estimator']::text[]) then
   raise exception using errcode='42501',message='Quote handoff access is required';
 end if;
 if p_channel is null or p_channel not in ('email','sms','messaging','in_person') then
   raise exception using errcode='22023',message='Manual delivery channel is invalid';
 end if;
 select token.* into token_record from public.quote_customer_response_tokens token
 join public.quote_versions version on version.business_id=token.business_id and version.id=token.quote_version_id
 join public.quotes quote on quote.business_id=version.business_id and quote.id=version.quote_id
 where token.business_id=p_business_id and token.id=p_response_token_id
   and token.revoked_at is null and token.expires_at>now()
   and quote.current_version_number=version.version_number and quote.status in ('sent','accepted')
   and exists(select 1 from public.quote_delivery_controls c
      where c.business_id=p_business_id and c.require_contractor_approval)
   and exists(select 1 from public.quote_contractor_approvals a
      where a.business_id=token.business_id and a.quote_version_id=token.quote_version_id)
 for update of quote;
 if not found then raise exception using errcode='42501',message='Approved active customer quote link is required'; end if;

 insert into public.quote_manual_handoffs (
   business_id,quote_id,quote_version_id,response_token_id,channel,recorded_by_user_id
 ) values (
   p_business_id,token_record.quote_id,token_record.quote_version_id,p_response_token_id,
   p_channel,caller_id
 ) on conflict (business_id,response_token_id) do nothing
 returning true into was_created;

 select * into saved from public.quote_manual_handoffs
 where business_id=p_business_id and response_token_id=p_response_token_id;

 if saved.channel<>p_channel then
   raise exception using errcode='22023',message='The handoff is already recorded with a different channel';
 end if;
 if was_created then
   insert into public.business_audit_events (business_id,actor_user_id,action,entity_type,entity_id,event_data)
   values (p_business_id,caller_id,'quote.manual_handoff_recorded','quote',saved.quote_id::text,
     jsonb_build_object('quote_version_id',saved.quote_version_id,'response_token_id',saved.response_token_id,
       'channel',saved.channel));
 end if;
 return jsonb_build_object('handoffId',saved.id,'quoteVersionId',saved.quote_version_id,
   'channel',saved.channel,'recordedAt',saved.recorded_at);
end;
$$;
revoke all on function public.api_record_manual_quote_handoff(uuid,uuid,text) from public,anon;
grant execute on function public.api_record_manual_quote_handoff(uuid,uuid,text) to authenticated;
