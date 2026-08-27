-- Stage 20: server-only, database-backed API rate limiting. Subjects are
-- irreversible keyed hashes produced by Netlify; raw IP addresses are never stored.

create table private.api_rate_limit_buckets (
  scope text not null check (scope ~ '^[a-z][a-z0-9_.-]{2,63}$'),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 100000),
  updated_at timestamptz not null default now(),
  primary key (scope, subject_hash, window_started_at)
);

alter table private.api_rate_limit_buckets enable row level security;
alter table private.api_rate_limit_buckets force row level security;
revoke all on table private.api_rate_limit_buckets from public, anon, authenticated, service_role;

create index api_rate_limit_buckets_cleanup_idx
on private.api_rate_limit_buckets (window_started_at);

create or replace function public.service_check_api_rate_limit(
  p_scope text,
  p_subject_hash text,
  p_request_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_time timestamptz := pg_catalog.clock_timestamp();
  window_start timestamptz;
  next_count integer;
  retry_after_seconds integer;
begin
  if p_scope !~ '^[a-z][a-z0-9_.-]{2,63}$'
    or p_subject_hash !~ '^[0-9a-f]{64}$'
    or p_request_limit not between 1 and 1000
    or p_window_seconds not between 10 and 86400 then
    raise exception using errcode = '22023', message = 'Rate limit request is invalid';
  end if;

  window_start := pg_catalog.to_timestamp(
    pg_catalog.floor(extract(epoch from request_time) / p_window_seconds) * p_window_seconds
  );

  insert into private.api_rate_limit_buckets(scope, subject_hash, window_started_at, request_count, updated_at)
  values(p_scope, p_subject_hash, window_start, 1, request_time)
  on conflict(scope, subject_hash, window_started_at) do update
    set request_count = private.api_rate_limit_buckets.request_count + 1,
        updated_at = excluded.updated_at
  returning request_count into next_count;

  if pg_catalog.random() < 0.01 then
    delete from private.api_rate_limit_buckets bucket
    where bucket.window_started_at < request_time - interval '2 days';
  end if;

  retry_after_seconds := greatest(
    1,
    pg_catalog.ceil(extract(epoch from (window_start + pg_catalog.make_interval(secs => p_window_seconds) - request_time)))::integer
  );
  return pg_catalog.jsonb_build_object(
    'allowed', next_count <= p_request_limit,
    'limit', p_request_limit,
    'remaining', greatest(0, p_request_limit - next_count),
    'retryAfterSeconds', retry_after_seconds
  );
end;
$$;

revoke all on function public.service_check_api_rate_limit(text,text,integer,integer)
from public, anon, authenticated, service_role;
grant execute on function public.service_check_api_rate_limit(text,text,integer,integer)
to service_role;