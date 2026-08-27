-- Correct Stage 17 schema-pinned text normalization for PostgreSQL.

create or replace function public.api_prepare_ai_intake(
  p_business_id uuid,
  p_run_id uuid,
  p_input_kind text,
  p_input_text text,
  p_bucket_id text,
  p_object_path text,
  p_mime_type text,
  p_size_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_kind text := pg_catalog.lower(pg_catalog.btrim(p_input_kind));
  clean_text text := nullif(pg_catalog.btrim(p_input_text), '');
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'AI intake access is required';
  end if;
  if p_run_id is null or clean_kind not in ('text', 'voice', 'photo') then
    raise exception using errcode = '22023', message = 'AI intake request is invalid';
  end if;
  if (
    clean_kind = 'text' and (
      clean_text is null or char_length(clean_text) not between 3 and 12000
      or p_bucket_id is not null or p_object_path is not null
      or p_mime_type is not null or p_size_bytes is not null
    )
  ) or (
    clean_kind in ('voice', 'photo') and (
      clean_text is not null or p_bucket_id <> 'quickquote-ai-intake'
      or p_object_path is null or p_mime_type is null or p_size_bytes is null
      or p_size_bytes not between 1 and 5242880
      or pg_catalog.split_part(p_object_path, '/', 1) <> p_business_id::text
      or pg_catalog.split_part(p_object_path, '/', 2) <> caller_id::text
      or pg_catalog.split_part(p_object_path, '/', 3) <> p_run_id::text
      or p_object_path ~ '(^|/)\.\.?(/|$)'
      or (clean_kind = 'photo' and p_mime_type not in ('image/jpeg', 'image/png', 'image/webp'))
      or (clean_kind = 'voice' and p_mime_type not in ('audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/x-m4a'))
    )
  ) then
    raise exception using errcode = '22023', message = 'AI intake request is invalid';
  end if;
  if (select pg_catalog.count(*) from public.ai_intake_runs run
      where run.created_by_user_id = caller_id
        and run.created_at >= pg_catalog.now() - interval '1 minute') >= 5
    or (select pg_catalog.count(*) from public.ai_intake_runs run
      where run.created_by_user_id = caller_id
        and run.created_at >= pg_catalog.now() - interval '1 day') >= 50 then
    raise exception using errcode = '54000', message = 'AI intake rate limit reached';
  end if;
  insert into public.ai_intake_runs (
    id, business_id, input_kind, input_text, bucket_id, object_path,
    mime_type, size_bytes, created_by_user_id
  ) values (
    p_run_id, p_business_id, clean_kind, clean_text, p_bucket_id, p_object_path,
    p_mime_type, p_size_bytes, caller_id
  );
  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'ai.intake.prepared', 'ai_intake', p_run_id::text,
    pg_catalog.jsonb_build_object('inputKind', clean_kind)
  );
  return pg_catalog.jsonb_build_object('runId', p_run_id, 'status', 'prepared');
end;
$$;

create or replace function public.api_complete_ai_intake(
  p_business_id uuid,
  p_run_id uuid,
  p_model text,
  p_prompt_version text,
  p_suggestions jsonb,
  p_transcript text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor_id uuid;
begin
  if p_model is null or char_length(pg_catalog.btrim(p_model)) not between 2 and 120
    or p_prompt_version is null or char_length(pg_catalog.btrim(p_prompt_version)) not between 2 and 120
    or p_suggestions is null or pg_catalog.jsonb_typeof(p_suggestions) <> 'object'
    or pg_catalog.octet_length(p_suggestions::text) > 100000
    or coalesce((p_suggestions ->> 'schemaVersion')::integer, 0) <> 1
    or private.ai_json_contains_forbidden_key(p_suggestions)
    or (p_transcript is not null and char_length(p_transcript) > 12000) then
    raise exception using errcode = '22023', message = 'AI intake result is invalid';
  end if;
  if pg_catalog.jsonb_typeof(p_suggestions -> 'itemMatches') <> 'array'
    or exists (
      select 1 from pg_catalog.jsonb_array_elements(p_suggestions -> 'itemMatches') match
      where not exists (
        select 1 from public.price_book_items item
        join public.price_book_item_versions version
          on version.business_id = item.business_id and version.item_id = item.id
         and version.version_number = item.current_version
        where item.business_id = p_business_id and item.is_active
          and item.id::text = match ->> 'itemId'
          and version.version_number::text = match ->> 'version'
      )
    ) then
    raise exception using errcode = '22023', message = 'AI price-book match is invalid';
  end if;
  update public.ai_intake_runs run
  set model = pg_catalog.btrim(p_model), prompt_version = pg_catalog.btrim(p_prompt_version),
      suggestions = p_suggestions, transcript = nullif(pg_catalog.btrim(p_transcript), ''),
      status = 'completed', completed_at = pg_catalog.now()
  where run.business_id = p_business_id and run.id = p_run_id and run.status = 'prepared'
  returning run.created_by_user_id into actor_id;
  if actor_id is null then raise exception using errcode = '55000', message = 'AI intake is unavailable'; end if;
  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, actor_id, 'ai.intake.completed', 'ai_intake', p_run_id::text,
    pg_catalog.jsonb_build_object('model', pg_catalog.btrim(p_model), 'promptVersion', pg_catalog.btrim(p_prompt_version))
  );
end;
$$;

create or replace function public.api_fail_ai_intake(
  p_business_id uuid,
  p_run_id uuid,
  p_error_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  clean_code text := pg_catalog.upper(pg_catalog.btrim(p_error_code));
begin
  if clean_code is null or char_length(clean_code) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'AI failure code is invalid';
  end if;
  update public.ai_intake_runs run
  set status = 'failed', last_error_code = clean_code, failed_at = pg_catalog.now()
  where run.business_id = p_business_id and run.id = p_run_id and run.status = 'prepared'
  returning run.created_by_user_id into actor_id;
  if actor_id is null then return; end if;
  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, actor_id, 'ai.intake.failed', 'ai_intake', p_run_id::text,
    pg_catalog.jsonb_build_object('errorCode', clean_code)
  );
end;
$$;
