import { readFile } from 'node:fs/promises';

const migrationPath = 'supabase/migrations/20260823210446_stage3_tenant_security_contract.sql';
const extensionMigrationPath = 'supabase/migrations/20260823210614_stage3_move_pgtap_extension.sql';
const testPath = 'supabase/tests/202608240004_stage3_tenant_security_contract.test.sql';
const standardPath = 'docs/quote-agent/04-stage-3-tenant-security-standard.md';

const [migration, extensionMigration, databaseTest, standard] = await Promise.all([
  readFile(migrationPath, 'utf8'),
  readFile(extensionMigrationPath, 'utf8'),
  readFile(testPath, 'utf8'),
  readFile(standardPath, 'utf8'),
]);

const migrationChecks = [
  ['future authenticated table grants default to denied', /alter default privileges[\s\S]+revoke all on tables from anon, authenticated;/i],
  ['future authenticated sequence grants default to denied', /alter default privileges[\s\S]+revoke all on sequences from anon, authenticated;/i],
  ['future public and private function execution defaults to denied', /alter default privileges for role postgres in schema public, private\s+revoke execute on functions from public, anon, authenticated;/i],
  ['generic role helper exists', /create or replace function private\.has_business_role\s*\([\s\S]+allowed_roles text\[\]/i],
  ['role helper is stable', /returns boolean[\s\S]+stable[\s\S]+security definer/i],
  ['role helper pins its search path', /security definer\s+set search_path = ''/i],
  ['role helper checks authenticated caller', /\(select auth\.uid\(\)\) is not null/i],
  ['role helper rejects unknown roles', /allowed_roles <@ array\['owner', 'admin', 'estimator', 'viewer'\]::text\[\]/i],
  ['role helper requires active membership', /member\.status = 'active'/i],
  ['role helper requires active business', /business\.status = 'active'/i],
  ['member wrapper delegates to role helper', /function private\.is_active_business_member[\s\S]+private\.has_business_role/i],
  ['manager wrapper delegates to owner and admin roles', /function private\.can_manage_business[\s\S]+array\['owner', 'admin'\]::text\[\]/i],
  ['generic helper public execution is revoked', /revoke all on function private\.has_business_role\(uuid, text\[\]\) from public;/i],
  ['anonymous create_business execution is revoked', /revoke all on function public\.create_business\(text\) from anon;/i],
  ['generic helper is executable by authenticated policies', /grant execute on function private\.has_business_role\(uuid, text\[\]\) to authenticated;/i],
];

for (const [description, pattern] of migrationChecks) {
  if (!pattern.test(migration)) {
    throw new Error(`Stage 3 migration check failed: ${description}`);
  }
}

if (!/alter extension pgtap set schema extensions;/i.test(extensionMigration)) {
  throw new Error('Stage 3 extension check failed: pgTAP must be outside public.');
}

const testChecks = [
  ['pgTAP has twenty-nine planned checks', /select plan\(29\);/i],
  ['fixture has tenant foreign key', /business_id uuid not null references public\.businesses\(id\)/i],
  ['fixture has business-led index', /stage3_tenant_security_fixture_business_id_idx[\s\S]+\(business_id, id\)/i],
  ['fixture enables RLS', /alter table public\.stage3_tenant_security_fixture enable row level security;/i],
  ['fixture forces RLS', /alter table public\.stage3_tenant_security_fixture force row level security;/i],
  ['insert policy has with check', /for insert to authenticated\s+with check/i],
  ['update policy has using and with check', /for update to authenticated[\s\S]+using[\s\S]+with check/i],
  ['tenant identifier is not update-granted', /grant update \(note\) on table public\.stage3_tenant_security_fixture to authenticated;/i],
  ['owner behavior is tested', /Owner can insert into their business/i],
  ['estimator behavior is tested', /Estimator can update an allowed column/i],
  ['viewer denial is tested', /Viewer cannot update tenant data/i],
  ['disabled membership denial is tested', /Disabled membership is denied/i],
  ['suspended business denial is tested', /Suspended business is denied/i],
  ['anonymous denial is tested', /Anonymous table access is denied/i],
  ['anonymous business RPC denial is tested', /Anonymous business creation RPC access is denied/i],
];

for (const [description, pattern] of testChecks) {
  if (!pattern.test(databaseTest)) {
    throw new Error(`Stage 3 database test check failed: ${description}`);
  }
}

const standardChecks = [
  ['standard requires business_id', /business_id/i],
  ['standard requires tenant foreign keys', /foreign key/i],
  ['standard requires business-led indexes', /business-led index/i],
  ['standard requires RLS', /Row Level Security/i],
  ['standard requires explicit grants', /explicit grants/i],
  ['standard requires tenant tests', /cross-business/i],
  ['standard protects accepted quote history', /accepted quote/i],
];

for (const [description, pattern] of standardChecks) {
  if (!pattern.test(standard)) {
    throw new Error(`Stage 3 standard check failed: ${description}`);
  }
}

if (/auth\.role\s*\(/i.test(migration) || /auth\.role\s*\(/i.test(databaseTest)) {
  throw new Error('Stage 3 must not use deprecated auth.role().');
}

console.log('Stage 3 tenant security contract check passed.');
