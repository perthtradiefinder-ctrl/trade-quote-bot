-- Stage 12: narrow quote-default update boundary for the authenticated settings UI.
create or replace function public.update_business_quote_defaults(
  p_business_id uuid,
  p_default_quote_valid_days integer,
  p_payment_terms text,
  p_quote_number_prefix text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare caller_id uuid := auth.uid(); clean_terms text := nullif(trim(p_payment_terms), ''); clean_prefix text := upper(trim(p_quote_number_prefix));
begin
  if caller_id is null then raise exception using errcode='42501',message='Authentication is required'; end if;
  if not private.can_manage_business(p_business_id) then raise exception using errcode='42501',message='Business manager access is required'; end if;
  if p_default_quote_valid_days not between 1 and 365 or clean_prefix is null or clean_prefix !~ '^[A-Z0-9-]{1,12}$' or (clean_terms is not null and char_length(clean_terms) not between 2 and 2000) then raise exception using errcode='22023',message='Quote defaults are invalid'; end if;
  update public.business_profiles set default_quote_valid_days=p_default_quote_valid_days,payment_terms=clean_terms,quote_number_prefix=clean_prefix where business_id=p_business_id;
  if not found then raise exception using errcode='22023',message='Business profile must be completed first'; end if;
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data) values(p_business_id,caller_id,'business_quote_defaults.updated','business_profile',p_business_id::text,jsonb_build_object('default_quote_valid_days',p_default_quote_valid_days,'quote_number_prefix',clean_prefix));
  return p_business_id;
end; $$;
revoke all on function public.update_business_quote_defaults(uuid,integer,text,text) from public,anon;
grant execute on function public.update_business_quote_defaults(uuid,integer,text,text) to authenticated;
