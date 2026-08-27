-- Stage 4: tenant-scoped business profiles and quote-document defaults.

create or replace function private.is_valid_abn(candidate text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when candidate !~ '^[0-9]{11}$' then false
    else (
      ((substr(candidate, 1, 1)::integer - 1) * 10)
      + (substr(candidate, 2, 1)::integer * 1)
      + (substr(candidate, 3, 1)::integer * 3)
      + (substr(candidate, 4, 1)::integer * 5)
      + (substr(candidate, 5, 1)::integer * 7)
      + (substr(candidate, 6, 1)::integer * 9)
      + (substr(candidate, 7, 1)::integer * 11)
      + (substr(candidate, 8, 1)::integer * 13)
      + (substr(candidate, 9, 1)::integer * 15)
      + (substr(candidate, 10, 1)::integer * 17)
      + (substr(candidate, 11, 1)::integer * 19)
    ) % 89 = 0
  end;
$$;

create table public.business_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  legal_name text not null check (char_length(trim(legal_name)) between 2 and 160),
  abn text check (abn is null or private.is_valid_abn(abn)),
  contact_name text check (contact_name is null or char_length(trim(contact_name)) between 2 and 120),
  contact_email text check (
    contact_email is null
    or contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  ),
  contact_phone text check (contact_phone is null or char_length(trim(contact_phone)) between 6 and 30),
  address_line_1 text check (address_line_1 is null or char_length(trim(address_line_1)) between 2 and 160),
  address_line_2 text check (address_line_2 is null or char_length(trim(address_line_2)) between 2 and 160),
  suburb text check (suburb is null or char_length(trim(suburb)) between 2 and 100),
  state text check (state is null or state in ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA')),
  postcode text check (postcode is null or postcode ~ '^[0-9]{4}$'),
  country_code text not null default 'AU' check (country_code = 'AU'),
  website text check (website is null or char_length(trim(website)) between 4 and 240),
  gst_registered boolean not null default true,
  gst_rate_basis_points integer not null default 1000 check (gst_rate_basis_points between 0 and 10000),
  currency_code text not null default 'AUD' check (currency_code = 'AUD'),
  default_quote_valid_days integer not null default 30 check (default_quote_valid_days between 1 and 365),
  quote_number_prefix text not null default 'Q' check (quote_number_prefix ~ '^[A-Z0-9-]{1,12}$'),
  payment_terms text check (payment_terms is null or char_length(trim(payment_terms)) between 2 and 2000),
  logo_storage_path text check (
    logo_storage_path is null
    or (
      char_length(trim(logo_storage_path)) between 3 and 500
      and position('..' in logo_storage_path) = 0
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger business_profiles_set_updated_at
before update on public.business_profiles
for each row execute function private.set_updated_at();

alter table public.business_profiles enable row level security;
alter table public.business_profiles force row level security;

create policy business_profiles_select_member
on public.business_profiles
for select to authenticated
using ((select private.is_active_business_member(business_id)));

revoke all on table public.business_profiles from anon, authenticated;
grant select on table public.business_profiles to authenticated;

create or replace function public.upsert_business_profile(
  p_business_id uuid,
  p_legal_name text,
  p_abn text default null,
  p_contact_name text default null,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_address_line_1 text default null,
  p_address_line_2 text default null,
  p_suburb text default null,
  p_state text default null,
  p_postcode text default null,
  p_website text default null,
  p_gst_registered boolean default true,
  p_gst_rate_basis_points integer default 1000,
  p_default_quote_valid_days integer default 30,
  p_quote_number_prefix text default 'Q',
  p_payment_terms text default null,
  p_logo_storage_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  clean_legal_name text := trim(p_legal_name);
  clean_abn text := case
    when p_abn is null then null
    else nullif(regexp_replace(trim(p_abn), '[[:space:]-]', '', 'g'), '')
  end;
  clean_email text := nullif(lower(trim(p_contact_email)), '');
  clean_state text := nullif(upper(trim(p_state)), '');
  clean_postcode text := nullif(trim(p_postcode), '');
  clean_prefix text := upper(trim(p_quote_number_prefix));
  profile_exists boolean;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  if not private.can_manage_business(p_business_id) then
    raise exception using errcode = '42501', message = 'Business manager access is required';
  end if;

  if clean_legal_name is null or char_length(clean_legal_name) not between 2 and 160 then
    raise exception using errcode = '22023', message = 'Legal name must be between 2 and 160 characters';
  end if;

  if clean_abn is not null and not private.is_valid_abn(clean_abn) then
    raise exception using errcode = '22023', message = 'ABN is invalid';
  end if;

  if clean_email is not null and clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception using errcode = '22023', message = 'Contact email is invalid';
  end if;

  if clean_state is not null and clean_state not in ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA') then
    raise exception using errcode = '22023', message = 'Australian state is invalid';
  end if;

  if clean_postcode is not null and clean_postcode !~ '^[0-9]{4}$' then
    raise exception using errcode = '22023', message = 'Postcode must contain four digits';
  end if;

  if p_gst_rate_basis_points not between 0 and 10000 then
    raise exception using errcode = '22023', message = 'GST rate basis points are invalid';
  end if;

  if p_default_quote_valid_days not between 1 and 365 then
    raise exception using errcode = '22023', message = 'Quote validity days are invalid';
  end if;

  if clean_prefix is null or clean_prefix !~ '^[A-Z0-9-]{1,12}$' then
    raise exception using errcode = '22023', message = 'Quote number prefix is invalid';
  end if;

  select exists (
    select 1 from public.business_profiles profile
    where profile.business_id = p_business_id
  ) into profile_exists;

  insert into public.business_profiles (
    business_id,
    legal_name,
    abn,
    contact_name,
    contact_email,
    contact_phone,
    address_line_1,
    address_line_2,
    suburb,
    state,
    postcode,
    website,
    gst_registered,
    gst_rate_basis_points,
    default_quote_valid_days,
    quote_number_prefix,
    payment_terms,
    logo_storage_path
  )
  values (
    p_business_id,
    clean_legal_name,
    clean_abn,
    nullif(trim(p_contact_name), ''),
    clean_email,
    nullif(trim(p_contact_phone), ''),
    nullif(trim(p_address_line_1), ''),
    nullif(trim(p_address_line_2), ''),
    nullif(trim(p_suburb), ''),
    clean_state,
    clean_postcode,
    nullif(trim(p_website), ''),
    p_gst_registered,
    p_gst_rate_basis_points,
    p_default_quote_valid_days,
    clean_prefix,
    nullif(trim(p_payment_terms), ''),
    nullif(trim(p_logo_storage_path), '')
  )
  on conflict (business_id) do update set
    legal_name = excluded.legal_name,
    abn = excluded.abn,
    contact_name = excluded.contact_name,
    contact_email = excluded.contact_email,
    contact_phone = excluded.contact_phone,
    address_line_1 = excluded.address_line_1,
    address_line_2 = excluded.address_line_2,
    suburb = excluded.suburb,
    state = excluded.state,
    postcode = excluded.postcode,
    website = excluded.website,
    gst_registered = excluded.gst_registered,
    gst_rate_basis_points = excluded.gst_rate_basis_points,
    default_quote_valid_days = excluded.default_quote_valid_days,
    quote_number_prefix = excluded.quote_number_prefix,
    payment_terms = excluded.payment_terms,
    logo_storage_path = excluded.logo_storage_path;

  insert into public.business_audit_events (
    business_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    event_data
  )
  values (
    p_business_id,
    caller_id,
    case when profile_exists then 'business_profile.updated' else 'business_profile.created' end,
    'business_profile',
    p_business_id::text,
    jsonb_build_object(
      'gst_registered', p_gst_registered,
      'gst_rate_basis_points', p_gst_rate_basis_points,
      'default_quote_valid_days', p_default_quote_valid_days
    )
  );

  return p_business_id;
end;
$$;

revoke all on function private.is_valid_abn(text) from public, anon, authenticated;
revoke all on function public.upsert_business_profile(
  uuid, text, text, text, text, text, text, text, text, text, text, text,
  boolean, integer, integer, text, text, text
) from public, anon;

grant execute on function public.upsert_business_profile(
  uuid, text, text, text, text, text, text, text, text, text, text, text,
  boolean, integer, integer, text, text, text
) to authenticated;
