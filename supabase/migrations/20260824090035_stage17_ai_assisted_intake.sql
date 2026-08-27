-- Stage 17: optional AI-assisted intake with immutable review evidence.

create table public.ai_intake_runs (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  input_kind text not null check (input_kind in ('text', 'voice', 'photo')),
  input_text text check (input_text is null or char_length(input_text) between 3 and 12000),
  bucket_id text check (bucket_id is null or bucket_id = 'quickquote-ai-intake'),
  object_path text check (
    object_path is null or (
      char_length(object_path) between 10 and 800
      and object_path !~ '(^|/)\.\.?(/|$)'
    )
  ),
  mime_type text check (mime_type is null or mime_type in (
    'image/jpeg', 'image/png', 'image/webp',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/x-m4a'
  )),
  size_bytes bigint check (size_bytes is null or size_bytes between 1 and 5242880),
  model text check (model is null or char_length(model) between 2 and 120),
  prompt_version text check (prompt_version is null or char_length(prompt_version) between 2 and 120),
  transcript text check (transcript is null or char_length(transcript) <= 12000),
  suggestions jsonb check (
    suggestions is null or (
      pg_catalog.jsonb_typeof(suggestions) = 'object'
      and pg_catalog.octet_length(suggestions::text) <= 100000
    )
  ),
  status text not null default 'prepared' check (status in ('prepared', 'completed', 'failed')),
  last_error_code text check (
    last_error_code is null or char_length(last_error_code) between 2 and 80
  ),
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  failed_at timestamptz,
  unique (business_id, id),
  check (
    (input_kind = 'text' and input_text is not null and bucket_id is null and object_path is null and mime_type is null and size_bytes is null)
    or
    (input_kind in ('voice', 'photo') and input_text is null and bucket_id = 'quickquote-ai-intake' and object_path is not null and mime_type is not null and size_bytes is not null)
  ),
  check (
    (status = 'prepared' and suggestions is null and completed_at is null and failed_at is null and last_error_code is null)
    or
    (status = 'completed' and suggestions is not null and model is not null and prompt_version is not null and completed_at is not null and failed_at is null and last_error_code is null)
    or
    (status = 'failed' and suggestions is null and completed_at is null and failed_at is not null and last_error_code is not null)
  )
);

create index ai_intake_runs_business_created_idx
  on public.ai_intake_runs (business_id, created_at desc, id);

create index ai_intake_runs_actor_recent_idx
  on public.ai_intake_runs (created_by_user_id, created_at desc);

create table public.ai_intake_reviews (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete restrict,
  run_id uuid not null,
  accepted_keys jsonb not null check (pg_catalog.jsonb_typeof(accepted_keys) = 'array'),
  rejected_keys jsonb not null check (pg_catalog.jsonb_typeof(rejected_keys) = 'array'),
  reviewed_by_user_id uuid not null,
  reviewed_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, run_id),
  foreign key (business_id, run_id)
    references public.ai_intake_runs(business_id, id) on delete restrict
);

create index ai_intake_reviews_business_reviewed_idx
  on public.ai_intake_reviews (business_id, reviewed_at desc, id);

alter table public.ai_intake_runs enable row level security;
alter table public.ai_intake_runs force row level security;
alter table public.ai_intake_reviews enable row level security;
alter table public.ai_intake_reviews force row level security;

create policy ai_intake_runs_select_estimator
on public.ai_intake_runs for select to authenticated
using ((select private.has_business_role(
  business_id, array['owner', 'admin', 'estimator']::text[]
)));

create policy ai_intake_reviews_select_estimator
on public.ai_intake_reviews for select to authenticated
using ((select private.has_business_role(
  business_id, array['owner', 'admin', 'estimator']::text[]
)));

revoke all on table public.ai_intake_runs from public, anon, authenticated, service_role;
revoke all on table public.ai_intake_reviews from public, anon, authenticated, service_role;
grant select on table public.ai_intake_runs to authenticated;
grant select on table public.ai_intake_reviews to authenticated;
grant select, insert, update on table public.ai_intake_runs to service_role;
grant select, insert on table public.ai_intake_reviews to service_role;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
) values (
  'quickquote-ai-intake',
  'quickquote-ai-intake',
  false,
  5242880,
  array[
    'image/jpeg', 'image/png', 'image/webp',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/x-m4a'
  ]::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Paths are business-id/user-id/run-id/random-file-name. Every segment is checked
-- as text so an attacker-controlled path can never trigger an unsafe UUID cast.
create or replace function private.ai_intake_path_has_role(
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
    and pg_catalog.split_part(p_object_name, '/', 2) = (select auth.uid())::text
    and exists (
      select 1 from public.businesses business
      where business.id::text = pg_catalog.split_part(p_object_name, '/', 1)
        and private.has_business_role(business.id, p_allowed_roles)
    )
    and pg_catalog.split_part(p_object_name, '/', 3) ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
$$;

revoke all on function private.ai_intake_path_has_role(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function private.ai_intake_path_has_role(text, text[])
  to authenticated;

create policy quickquote_ai_intake_select_estimator
on storage.objects for select to authenticated
using (
  bucket_id = 'quickquote-ai-intake'
  and (select private.ai_intake_path_has_role(
    name, array['owner', 'admin', 'estimator']::text[]
  ))
);

create policy quickquote_ai_intake_insert_estimator
on storage.objects for insert to authenticated
with check (
  bucket_id = 'quickquote-ai-intake'
  and owner_id = (select auth.uid())::text
  and (select private.ai_intake_path_has_role(
    name, array['owner', 'admin', 'estimator']::text[]
  ))
);

create policy quickquote_ai_intake_delete_estimator
on storage.objects for delete to authenticated
using (
  bucket_id = 'quickquote-ai-intake'
  and owner_id = (select auth.uid())::text
  and (select private.ai_intake_path_has_role(
    name, array['owner', 'admin', 'estimator']::text[]
  ))
);

create or replace function private.ai_json_contains_forbidden_key(p_value jsonb)
returns boolean
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  current_key text;
  current_value jsonb;
begin
  if pg_catalog.jsonb_typeof(p_value) = 'object' then
    for current_key, current_value in
      select entry.key, entry.value from pg_catalog.jsonb_each(p_value) entry
    loop
      if pg_catalog.lower(current_key) = any(array[
        'quantity', 'quantities', 'measurement', 'measurements', 'area', 'length',
        'width', 'depth', 'rate', 'rates', 'cost', 'costs', 'price', 'prices',
        'markup', 'gst', 'deposit', 'subtotal', 'total', 'totals', 'margin',
        'profit', 'waste'
      ]::text[]) or private.ai_json_contains_forbidden_key(current_value) then
        return true;
      end if;
    end loop;
  elsif pg_catalog.jsonb_typeof(p_value) = 'array' then
    for current_value in select element.value from pg_catalog.jsonb_array_elements(p_value) element
    loop
      if private.ai_json_contains_forbidden_key(current_value) then return true; end if;
    end loop;
  end if;
  return false;
end;
$$;

revoke all on function private.ai_json_contains_forbidden_key(jsonb)
  from public, anon, authenticated, service_role;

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
  clean_kind text := pg_catalog.lower(pg_catalog.trim(p_input_kind));
  clean_text text := nullif(pg_catalog.trim(p_input_text), '');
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
declare
  actor_id uuid;
begin
  if p_model is null or char_length(trim(p_model)) not between 2 and 120
    or p_prompt_version is null or char_length(trim(p_prompt_version)) not between 2 and 120
    or p_suggestions is null or pg_catalog.jsonb_typeof(p_suggestions) <> 'object'
    or pg_catalog.octet_length(p_suggestions::text) > 100000
    or coalesce((p_suggestions ->> 'schemaVersion')::integer, 0) <> 1
    or private.ai_json_contains_forbidden_key(p_suggestions)
    or (p_transcript is not null and char_length(p_transcript) > 12000) then
    raise exception using errcode = '22023', message = 'AI intake result is invalid';
  end if;

  if pg_catalog.jsonb_typeof(p_suggestions -> 'itemMatches') <> 'array'
    or exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_suggestions -> 'itemMatches') match
      where not exists (
        select 1
        from public.price_book_items item
        join public.price_book_item_versions version
          on version.business_id = item.business_id
         and version.item_id = item.id
         and version.version_number = item.current_version
        where item.business_id = p_business_id
          and item.is_active
          and item.id::text = match ->> 'itemId'
          and version.version_number::text = match ->> 'version'
      )
    ) then
    raise exception using errcode = '22023', message = 'AI price-book match is invalid';
  end if;

  update public.ai_intake_runs run
  set model = trim(p_model), prompt_version = trim(p_prompt_version),
      suggestions = p_suggestions, transcript = nullif(trim(p_transcript), ''),
      status = 'completed', completed_at = pg_catalog.now()
  where run.business_id = p_business_id and run.id = p_run_id and run.status = 'prepared'
  returning run.created_by_user_id into actor_id;
  if actor_id is null then
    raise exception using errcode = '55000', message = 'AI intake is unavailable';
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, actor_id, 'ai.intake.completed', 'ai_intake', p_run_id::text,
    pg_catalog.jsonb_build_object('model', trim(p_model), 'promptVersion', trim(p_prompt_version))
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
  clean_code text := pg_catalog.upper(pg_catalog.trim(p_error_code));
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

create or replace function public.api_review_ai_intake(
  p_business_id uuid,
  p_run_id uuid,
  p_review_id uuid,
  p_accepted_keys text[],
  p_rejected_keys text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  result jsonb;
  run_suggestions jsonb;
  review_created boolean := false;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'AI review access is required';
  end if;
  if p_review_id is null or p_run_id is null
    or p_accepted_keys is null or p_rejected_keys is null
    or pg_catalog.cardinality(p_accepted_keys) > 200
    or pg_catalog.cardinality(p_rejected_keys) > 200
    or exists (select 1 from pg_catalog.unnest(p_accepted_keys || p_rejected_keys) key where key is null or char_length(key) not between 1 and 240)
    or (select pg_catalog.count(*) from pg_catalog.unnest(p_accepted_keys || p_rejected_keys) key)
       <> (select pg_catalog.count(distinct key) from pg_catalog.unnest(p_accepted_keys || p_rejected_keys) key) then
    raise exception using errcode = '22023', message = 'AI review is invalid';
  end if;

  select run.suggestions into run_suggestions
  from public.ai_intake_runs run
  where run.business_id = p_business_id and run.id = p_run_id
    and run.status = 'completed' and run.created_by_user_id = caller_id;
  if run_suggestions is null then
    raise exception using errcode = '42501', message = 'AI intake is unavailable';
  end if;

  if exists (
    select 1 from pg_catalog.jsonb_array_elements(run_suggestions -> 'itemMatches') match
    where match ->> 'suggestionKey' = any(p_accepted_keys)
      and (match ->> 'confidence')::numeric < 0.8
  ) then
    raise exception using errcode = '22023', message = 'Low-confidence matches require manual selection';
  end if;

  insert into public.ai_intake_reviews (
    id, business_id, run_id, accepted_keys, rejected_keys, reviewed_by_user_id
  ) values (
    p_review_id, p_business_id, p_run_id,
    pg_catalog.to_jsonb(p_accepted_keys), pg_catalog.to_jsonb(p_rejected_keys), caller_id
  )
  on conflict (business_id, run_id) do nothing
  returning pg_catalog.jsonb_build_object('reviewId', id, 'runId', run_id) into result;

  review_created := result is not null;
  if not review_created then
    select pg_catalog.jsonb_build_object('reviewId', review.id, 'runId', review.run_id)
    into result from public.ai_intake_reviews review
    where review.business_id = p_business_id and review.run_id = p_run_id
      and review.reviewed_by_user_id = caller_id;
  end if;
  if result is null then
    raise exception using errcode = '42501', message = 'AI review is unavailable';
  end if;

  if review_created then
    insert into public.business_audit_events (
      business_id, actor_user_id, action, entity_type, entity_id, event_data
    ) values (
      p_business_id, caller_id, 'ai.suggestions.reviewed', 'ai_intake', p_run_id::text,
      pg_catalog.jsonb_build_object(
        'acceptedCount', pg_catalog.cardinality(p_accepted_keys),
        'rejectedCount', pg_catalog.cardinality(p_rejected_keys)
      )
    );
  end if;
  return result;
end;
$$;

revoke all on function public.api_prepare_ai_intake(uuid, uuid, text, text, text, text, text, bigint)
  from public, anon, authenticated, service_role;
revoke all on function public.api_complete_ai_intake(uuid, uuid, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
revoke all on function public.api_fail_ai_intake(uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.api_review_ai_intake(uuid, uuid, uuid, text[], text[])
  from public, anon, authenticated, service_role;

grant execute on function public.api_prepare_ai_intake(uuid, uuid, text, text, text, text, text, bigint)
  to authenticated;
grant execute on function public.api_review_ai_intake(uuid, uuid, uuid, text[], text[])
  to authenticated;
grant execute on function public.api_complete_ai_intake(uuid, uuid, text, text, jsonb, text)
  to service_role;
grant execute on function public.api_fail_ai_intake(uuid, uuid, text)
  to service_role;
