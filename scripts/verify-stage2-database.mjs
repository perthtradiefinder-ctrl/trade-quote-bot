import { readFile } from 'node:fs/promises';

const migrationPath = 'supabase/migrations/20260823204110_stage2_multi_business_security.sql';
const grantsMigrationPath = 'supabase/migrations/20260823210121_stage2_private_rls_helper_grants.sql';
const authenticatedGrantsMigrationPath = 'supabase/migrations/20260823210545_stage2_restrict_authenticated_table_grants.sql';
const testPath = 'supabase/tests/202608240001_stage2_multi_business_security.test.sql';

const migration = await readFile(migrationPath, 'utf8');
const grantsMigration = await readFile(grantsMigrationPath, 'utf8');
const authenticatedGrantsMigration = await readFile(authenticatedGrantsMigrationPath, 'utf8');
const databaseTest = await readFile(testPath, 'utf8');

const checks = [
  ['pgcrypto extension is enabled', /create extension if not exists pgcrypto;/i],
  ['private schema is created', /create schema if not exists private;/i],
  ['businesses table exists', /create table if not exists public\.businesses\s*\(/i],
  ['business_members table exists', /create table if not exists public\.business_members\s*\(/i],
  ['business audit table exists', /create table if not exists public\.business_audit_events\s*\(/i],
  ['membership primary key scopes user to business', /primary key\s*\(\s*business_id\s*,\s*user_id\s*\)/i],
  ['membership lookup index exists', /business_members_user_business_idx/i],
  ['business audit lookup index exists', /business_audit_events_business_created_idx/i],
  ['updated_at trigger helper exists', /create or replace function private\.set_updated_at\(\)/i],
  ['active member helper exists', /create or replace function private\.is_active_business_member\(target_business_id uuid\)/i],
  ['manager helper exists', /create or replace function private\.can_manage_business\(target_business_id uuid\)/i],
  ['create_business RPC exists', /create or replace function public\.create_business\(initial_display_name text\)/i],
  ['create_business requires auth.uid', /caller_id uuid := auth\.uid\(\)/i],
  ['businesses RLS enabled', /alter table public\.businesses enable row level security;/i],
  ['businesses RLS forced', /alter table public\.businesses force row level security;/i],
  ['business_members RLS enabled', /alter table public\.business_members enable row level security;/i],
  ['business_members RLS forced', /alter table public\.business_members force row level security;/i],
  ['business_audit_events RLS enabled', /alter table public\.business_audit_events enable row level security;/i],
  ['business_audit_events RLS forced', /alter table public\.business_audit_events force row level security;/i],
  ['policies target authenticated role', /for select to authenticated/i],
  ['update policy has using and with check', /for update to authenticated\s+using[\s\S]+with check/i],
  ['anon grants are revoked', /revoke all on table public\.businesses from anon;/i],
  ['authenticated table grants are reset', /revoke all on table public\.businesses from authenticated;/i],
  ['create_business is granted to authenticated', /grant execute on function public\.create_business\(text\) to authenticated;/i],
  ['business status is not broadly client-editable', /grant update\s*\(\s*display_name\s*\) on table public\.businesses to authenticated;/i],
];

for (const [description, pattern] of checks) {
  if (!pattern.test(migration)) {
    throw new Error(`Stage 2 migration check failed: ${description}`);
  }
}

const grantsChecks = [
  ['private schema usage is granted to authenticated for RLS helper evaluation', /grant usage on schema private to authenticated;/i],
  ['active membership helper is executable by authenticated', /grant execute on function private\.is_active_business_member\(uuid\) to authenticated;/i],
  ['business manager helper is executable by authenticated', /grant execute on function private\.can_manage_business\(uuid\) to authenticated;/i],
];

for (const [description, pattern] of grantsChecks) {
  if (!pattern.test(grantsMigration)) {
    throw new Error(`Stage 2 helper grant check failed: ${description}`);
  }
}

const authenticatedGrantsChecks = [
  ['authenticated businesses grants are reset', /revoke all on table public\.businesses from authenticated;/i],
  ['authenticated membership grants are reset', /revoke all on table public\.business_members from authenticated;/i],
  ['authenticated audit grants are reset', /revoke all on table public\.business_audit_events from authenticated;/i],
  ['authenticated can update display name only', /grant update\s*\(\s*display_name\s*\) on table public\.businesses to authenticated;/i],
];

for (const [description, pattern] of authenticatedGrantsChecks) {
  if (!pattern.test(authenticatedGrantsMigration)) {
    throw new Error(`Stage 2 authenticated grant check failed: ${description}`);
  }
}

if (/auth\.role\s*\(/i.test(migration)) {
  throw new Error('Stage 2 migration must not use deprecated auth.role().');
}

if (/grant\s+select\s*,\s*update\s+on table public\.businesses to authenticated;/i.test(migration)) {
  throw new Error('Stage 2 migration must not grant unrestricted business updates.');
}

const databaseTestChecks = [
  ['pgTAP has ten planned checks', /select plan\(10\);/i],
  ['tenant read isolation is tested', /A member can read only their own business/i],
  ['audit read isolation is tested', /A member can read only their own audit events/i],
  ['direct business insert denial is tested', /Direct business inserts are denied/i],
  ['cross-business membership denial is tested', /Direct cross-business membership changes are denied/i],
  ['business status update denial is tested', /Business status cannot be client-edited/i],
  ['own business display name update is tested', /A manager can update their own business display name/i],
];

for (const [description, pattern] of databaseTestChecks) {
  if (!pattern.test(databaseTest)) {
    throw new Error(`Stage 2 database test check failed: ${description}`);
  }
}

console.log('Stage 2 database architecture check passed.');
