-- Stage 13: customer and job management with tenant-scoped private job files.

alter table public.jobs
  add column address_line_1 text,
  add column suburb text,
  add column state text,
  add column postcode text,
  add column site_notes text,
  add constraint jobs_address_line_1_length_check check (
    address_line_1 is null or char_length(trim(address_line_1)) between 2 and 240
  ),
  add constraint jobs_suburb_length_check check (
    suburb is null or char_length(trim(suburb)) between 2 and 120
  ),
  add constraint jobs_state_check check (
    state is null or state in ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA')
  ),
  add constraint jobs_postcode_check check (
    postcode is null or postcode ~ '^[0-9]{4}$'
  ),
  add constraint jobs_site_notes_length_check check (
    site_notes is null or char_length(trim(site_notes)) between 2 and 4000
  ),
  add constraint jobs_address_complete_check check (
    (address_line_1 is null and suburb is null and state is null and postcode is null)
    or
    (address_line_1 is not null and suburb is not null and state is not null and postcode is not null)
  );

create index jobs_business_status_updated_idx
  on public.jobs (business_id, status, updated_at desc, id);

create table public.job_files (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  job_id uuid not null,
  bucket_id text not null default 'quickquote-job-files'
    check (bucket_id = 'quickquote-job-files'),
  object_path text not null check (
    char_length(object_path) between 10 and 800
    and object_path !~ '(^|/)\.\.?(/|$)'
  ),
  original_filename text not null check (
    char_length(trim(original_filename)) between 1 and 240
  ),
  mime_type text not null check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
    'application/pdf', 'text/plain'
  )),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  file_kind text not null check (file_kind in ('photo', 'document')),
  uploaded_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (bucket_id, object_path),
  foreign key (business_id, job_id)
    references public.jobs(business_id, id)
    on delete restrict
);

create index job_files_business_job_created_idx
  on public.job_files (business_id, job_id, created_at desc, id);

alter table public.job_files enable row level security;
alter table public.job_files force row level security;

create policy job_files_select_member on public.job_files
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.job_files from public, anon, authenticated, service_role;
grant select on table public.job_files to authenticated;
grant select, insert on table public.job_files to service_role;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
) values (
  'quickquote-job-files',
  'quickquote-job-files',
  false,
  10485760,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
    'application/pdf', 'text/plain'
  ]::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage policies use a path of business-id/job-id/random-file-name.
-- The helper compares text representations instead of casting attacker-controlled paths.
create or replace function private.job_file_path_has_role(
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
    and exists (
      select 1
      from public.jobs job
      where job.business_id::text = pg_catalog.split_part(p_object_name, '/', 1)
        and job.id::text = pg_catalog.split_part(p_object_name, '/', 2)
        and private.has_business_role(job.business_id, p_allowed_roles)
    );
$$;

revoke all on function private.job_file_path_has_role(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function private.job_file_path_has_role(text, text[])
  to authenticated;

create policy quickquote_job_files_select_member
on storage.objects for select to authenticated
using (
  bucket_id = 'quickquote-job-files'
  and (select private.job_file_path_has_role(
    name,
    array['owner', 'admin', 'estimator', 'viewer']::text[]
  ))
);

create policy quickquote_job_files_insert_estimator
on storage.objects for insert to authenticated
with check (
  bucket_id = 'quickquote-job-files'
  and owner_id = (select auth.uid())::text
  and (select private.job_file_path_has_role(
    name,
    array['owner', 'admin', 'estimator']::text[]
  ))
);

create or replace function public.api_upsert_job(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_job jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  target_job_id uuid;
  requested_job_id uuid;
  target_customer_id uuid;
  clean_label text;
  clean_description text;
  clean_status text;
  clean_address_line_1 text;
  clean_suburb text;
  clean_state text;
  clean_postcode text;
  clean_site_notes text;
  normalized_request jsonb;
  request_hash text;
  result jsonb;
  created boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Job write access is required';
  end if;

  if p_idempotency_key is null or pg_catalog.jsonb_typeof(p_job) <> 'object' then
    raise exception using errcode = '22023', message = 'Job request is invalid';
  end if;

  begin
    requested_job_id := nullif(p_job ->> 'id', '')::uuid;
    target_customer_id := (p_job ->> 'customerId')::uuid;
  exception when invalid_text_representation or null_value_not_allowed then
    raise exception using errcode = '22023', message = 'Job request is invalid';
  end;

  clean_label := trim(p_job ->> 'label');
  clean_description := nullif(trim(p_job ->> 'description'), '');
  clean_status := coalesce(nullif(lower(trim(p_job ->> 'status')), ''), 'quoting');
  clean_address_line_1 := nullif(trim(p_job ->> 'addressLine1'), '');
  clean_suburb := nullif(trim(p_job ->> 'suburb'), '');
  clean_state := nullif(upper(trim(p_job ->> 'state')), '');
  clean_postcode := nullif(trim(p_job ->> 'postcode'), '');
  clean_site_notes := nullif(trim(p_job ->> 'siteNotes'), '');

  if target_customer_id is null
    or clean_label is null or char_length(clean_label) not between 2 and 160
    or (clean_description is not null and char_length(clean_description) not between 2 and 4000)
    or clean_status not in ('quoting', 'quoted', 'accepted', 'completed', 'cancelled')
    or (clean_address_line_1 is not null and char_length(clean_address_line_1) not between 2 and 240)
    or (clean_suburb is not null and char_length(clean_suburb) not between 2 and 120)
    or (clean_state is not null and clean_state not in ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'))
    or (clean_postcode is not null and clean_postcode !~ '^[0-9]{4}$')
    or (clean_site_notes is not null and char_length(clean_site_notes) not between 2 and 4000)
    or (
      pg_catalog.num_nonnulls(clean_address_line_1, clean_suburb, clean_state, clean_postcode)
      not in (0, 4)
    ) then
    raise exception using errcode = '22023', message = 'Job request is invalid';
  end if;

  if not exists (
    select 1 from public.customers customer
    where customer.business_id = p_business_id
      and customer.id = target_customer_id
  ) then
    raise exception using errcode = '42501', message = 'Customer is unavailable';
  end if;

  normalized_request := pg_catalog.jsonb_build_object(
    'id', requested_job_id,
    'customerId', target_customer_id,
    'label', clean_label,
    'description', clean_description,
    'status', clean_status,
    'addressLine1', clean_address_line_1,
    'suburb', clean_suburb,
    'state', clean_state,
    'postcode', clean_postcode,
    'siteNotes', clean_site_notes
  );
  request_hash := private.request_hash(normalized_request);
  result := private.claim_idempotency_key(
    p_business_id, caller_id, 'job.upsert', p_idempotency_key, request_hash
  );
  if result is not null then
    return result;
  end if;

  created := requested_job_id is null;
  target_job_id := coalesce(requested_job_id, gen_random_uuid());

  if created then
    insert into public.jobs (
      id, business_id, customer_id, label, description, status,
      address_line_1, suburb, state, postcode, site_notes
    ) values (
      target_job_id, p_business_id, target_customer_id, clean_label,
      clean_description, clean_status, clean_address_line_1, clean_suburb,
      clean_state, clean_postcode, clean_site_notes
    );
  else
    update public.jobs job
    set customer_id = target_customer_id,
        label = clean_label,
        description = clean_description,
        status = clean_status,
        address_line_1 = clean_address_line_1,
        suburb = clean_suburb,
        state = clean_state,
        postcode = clean_postcode,
        site_notes = clean_site_notes
    where job.id = target_job_id
      and job.business_id = p_business_id;

    if not found then
      raise exception using errcode = '42501', message = 'Job is unavailable';
    end if;
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id,
    caller_id,
    case when created then 'job.created' else 'job.updated' end,
    'job',
    target_job_id::text,
    pg_catalog.jsonb_build_object(
      'customer_id', target_customer_id,
      'status', clean_status,
      'address_changed', clean_address_line_1 is not null,
      'site_notes_present', clean_site_notes is not null
    )
  );

  result := pg_catalog.jsonb_build_object(
    'jobId', target_job_id,
    'created', created
  );
  perform private.complete_idempotency_key(
    p_business_id, caller_id, 'job.upsert', p_idempotency_key, result
  );
  return result;
end;
$$;

create or replace function public.api_register_job_file(
  p_business_id uuid,
  p_job_id uuid,
  p_object_path text,
  p_original_filename text,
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
  target_file_id uuid;
  clean_filename text := trim(p_original_filename);
  clean_mime_type text := lower(trim(p_mime_type));
  clean_object_path text := trim(p_object_path);
  clean_kind text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.has_business_role(p_business_id, array['owner', 'admin', 'estimator']) then
    raise exception using errcode = '42501', message = 'Job file write access is required';
  end if;

  if not exists (
    select 1 from public.jobs job
    where job.business_id = p_business_id and job.id = p_job_id
  ) then
    raise exception using errcode = '42501', message = 'Job is unavailable';
  end if;

  if pg_catalog.split_part(clean_object_path, '/', 1) <> p_business_id::text
    or pg_catalog.split_part(clean_object_path, '/', 2) <> p_job_id::text
    or pg_catalog.split_part(clean_object_path, '/', 3) = ''
    or clean_object_path ~ '(^|/)\.\.?(/|$)'
    or char_length(clean_object_path) not between 10 and 800
    or char_length(clean_filename) not between 1 and 240
    or clean_mime_type not in (
      'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
      'application/pdf', 'text/plain'
    )
    or p_size_bytes not between 1 and 10485760 then
    raise exception using errcode = '22023', message = 'Job file request is invalid';
  end if;

  if not exists (
    select 1 from storage.objects object
    where object.bucket_id = 'quickquote-job-files'
      and object.name = clean_object_path
      and object.owner_id = caller_id::text
  ) then
    raise exception using errcode = '22023', message = 'Uploaded file is unavailable';
  end if;

  clean_kind := case when clean_mime_type like 'image/%' then 'photo' else 'document' end;

  insert into public.job_files (
    business_id, job_id, object_path, original_filename, mime_type,
    size_bytes, file_kind, uploaded_by_user_id
  ) values (
    p_business_id, p_job_id, clean_object_path, clean_filename,
    clean_mime_type, p_size_bytes, clean_kind, caller_id
  )
  on conflict (bucket_id, object_path) do nothing
  returning id into target_file_id;

  if target_file_id is null then
    select file.id into target_file_id
    from public.job_files file
    where file.bucket_id = 'quickquote-job-files'
      and file.object_path = clean_object_path
      and file.business_id = p_business_id
      and file.job_id = p_job_id
      and file.uploaded_by_user_id = caller_id;
  end if;

  if target_file_id is null then
    raise exception using errcode = '23505', message = 'Job file already belongs to another record';
  end if;

  insert into public.business_audit_events (
    business_id, actor_user_id, action, entity_type, entity_id, event_data
  ) values (
    p_business_id, caller_id, 'job_file.created', 'job_file', target_file_id::text,
    pg_catalog.jsonb_build_object(
      'job_id', p_job_id,
      'mime_type', clean_mime_type,
      'size_bytes', p_size_bytes,
      'file_kind', clean_kind
    )
  );

  return pg_catalog.jsonb_build_object(
    'fileId', target_file_id,
    'jobId', p_job_id,
    'fileKind', clean_kind
  );
end;
$$;

revoke all on function public.api_upsert_job(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.api_register_job_file(uuid, uuid, text, text, text, bigint)
  from public, anon, authenticated, service_role;

grant execute on function public.api_upsert_job(uuid, uuid, jsonb)
  to authenticated;
grant execute on function public.api_register_job_file(uuid, uuid, text, text, text, bigint)
  to authenticated;
