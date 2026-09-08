-- Makeover Machine V1
-- Server-only write path. No anonymous/authenticated table access is granted.

create table if not exists public.makeover_projects (
  id uuid primary key default gen_random_uuid(),
  session_token uuid not null default gen_random_uuid(),
  source text not null default 'perth_outdoor_selector_makeover_v1',
  project_type text not null,
  existing_surface text,
  measured_area_m2 numeric(12,2) not null check (measured_area_m2 >= 0),
  waste_percent numeric(5,2) not null default 7 check (waste_percent >= 0 and waste_percent <= 30),
  order_area_m2 numeric(12,2) not null check (order_area_m2 >= 0),
  pattern text,
  paver_code text,
  paver_name text not null,
  paver_colour text not null,
  paver_size text,
  public_guide_price_per_m2 numeric(12,2) check (public_guide_price_per_m2 is null or public_guide_price_per_m2 >= 0),
  guide_material_total numeric(14,2) check (guide_material_total is null or guide_material_total >= 0),
  preview_type text not null default 'concept' check (preview_type in ('concept','ai')),
  source_image_path text,
  preview_image_path text,
  status text not null default 'QUOTE_REQUESTED' check (status in ('DRAFT','PREVIEW_READY','QUOTE_REQUESTED','QUICKQUOTE_CREATED','CLOSED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.makeover_leads (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.makeover_projects(id) on delete cascade,
  name text not null,
  suburb text not null,
  phone text,
  email text,
  notes text,
  quote_requested_at timestamptz not null default now(),
  quickquote_job_id uuid,
  created_at timestamptz not null default now(),
  constraint makeover_lead_contact_required check (
    nullif(btrim(coalesce(phone,'')), '') is not null
    or nullif(btrim(coalesce(email,'')), '') is not null
  )
);

create index if not exists makeover_projects_created_at_idx on public.makeover_projects(created_at desc);
create index if not exists makeover_projects_status_idx on public.makeover_projects(status, created_at desc);
create index if not exists makeover_leads_project_id_idx on public.makeover_leads(project_id);
create index if not exists makeover_leads_suburb_idx on public.makeover_leads(suburb);

alter table public.makeover_projects enable row level security;
alter table public.makeover_leads enable row level security;

revoke all on public.makeover_projects from anon, authenticated;
revoke all on public.makeover_leads from anon, authenticated;

-- Private storage bucket. Uploads/downloads are performed by the server-only service-role path.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'makeover-media',
  'makeover-media',
  false,
  6000000,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
