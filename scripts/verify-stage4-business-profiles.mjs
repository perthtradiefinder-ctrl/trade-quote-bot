import { readFile } from 'node:fs/promises';

const migration = await readFile('supabase/migrations/20260823221548_stage4_business_profiles.sql', 'utf8');
const databaseTest = await readFile('supabase/tests/202608240006_stage4_business_profiles.test.sql', 'utf8');

const migrationChecks = [
  ['ABN validator exists', /function private\.is_valid_abn\(candidate text\)/i],
  ['business profile table exists', /create table public\.business_profiles/i],
  ['business_id is the tenant primary key', /business_id uuid primary key references public\.businesses\(id\)/i],
  ['money and tax settings are explicit', /gst_rate_basis_points integer not null default 1000/i],
  ['Australian currency is fixed', /currency_code text not null default 'AUD'/i],
  ['RLS is enabled', /alter table public\.business_profiles enable row level security;/i],
  ['RLS is forced', /alter table public\.business_profiles force row level security;/i],
  ['member read policy exists', /business_profiles_select_member[\s\S]+private\.is_active_business_member\(business_id\)/i],
  ['direct authenticated writes are revoked', /revoke all on table public\.business_profiles from anon, authenticated;/i],
  ['authenticated read is explicit', /grant select on table public\.business_profiles to authenticated;/i],
  ['audited profile RPC exists', /function public\.upsert_business_profile/i],
  ['RPC requires manager access', /private\.can_manage_business\(p_business_id\)/i],
  ['RPC writes profile creation audit event', /business_profile\.created/i],
  ['RPC writes profile update audit event', /business_profile\.updated/i],
  ['anonymous RPC access is revoked', /from public, anon;/i],
];

for (const [description, pattern] of migrationChecks) {
  if (!pattern.test(migration)) {
    throw new Error(`Stage 4 migration check failed: ${description}`);
  }
}

const testChecks = [
  ['pgTAP plans twenty-four checks', /select plan\(24\);/i],
  ['cross-business reads are tested', /Cross-business profiles remain hidden/i],
  ['cross-business writes are tested', /Owner cannot write another business profile/i],
  ['direct writes are tested', /Direct profile updates are denied/i],
  ['estimator read access is tested', /Estimator can read their business profile/i],
  ['estimator write denial is tested', /Estimator cannot change the business profile/i],
  ['ABN validation is tested', /Invalid ABNs are rejected/i],
  ['GST validation is tested', /Invalid GST rates are rejected/i],
  ['audit events are tested', /Profile update writes a second audit event/i],
  ['anonymous denial is tested', /Anonymous profile RPC access is denied/i],
];

for (const [description, pattern] of testChecks) {
  if (!pattern.test(databaseTest)) {
    throw new Error(`Stage 4 database test check failed: ${description}`);
  }
}

console.log('Stage 4 business profile check passed.');
