-- Stage 16 hardening: only the verified server may confirm provider outcomes.
-- The authenticated user who prepared the delivery remains the audit actor.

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
  clean_provider_id text := trim(p_provider_message_id);
  delivery public.quote_email_deliveries%rowtype;
  first_completion boolean;
begin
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
      p_business_id, delivery.created_by_user_id, 'quote.email_sent',
      'quote', delivery.quote_id::text,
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
  clean_error text := left(
    regexp_replace(upper(trim(p_error_code)), '[^A-Z0-9_]', '_', 'g'), 80
  );
  delivery public.quote_email_deliveries%rowtype;
begin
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
    p_business_id, delivery.created_by_user_id, 'quote.email_failed',
    'quote', delivery.quote_id::text,
    pg_catalog.jsonb_build_object(
      'quote_version_id', delivery.quote_version_id,
      'delivery_id', delivery.id,
      'error_code', clean_error
    )
  );
end;
$$;

revoke all on function public.api_complete_quote_delivery(uuid, uuid, text)
  from public, anon, authenticated;
revoke all on function public.api_fail_quote_delivery(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.api_complete_quote_delivery(uuid, uuid, text)
  to service_role;
grant execute on function public.api_fail_quote_delivery(uuid, uuid, text)
  to service_role;
