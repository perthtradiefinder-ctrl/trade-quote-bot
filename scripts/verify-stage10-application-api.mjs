import { readFile } from "node:fs/promises";

const paths = {
  migration: "supabase/migrations/202608240014_stage10_authenticated_application_api.sql",
  denyMigration: "supabase/migrations/202608240015_stage10_idempotency_deny_policy.sql",
  databaseTest: "supabase/tests/202608240014_stage10_authenticated_application_api.test.sql",
  api: "lib/application-api.ts",
  serverAuth: "lib/server-auth.ts",
  endpoint: "netlify/quickquote-functions/application-api.mts",
  unitTest: "test/application-api.test.ts",
  runbook: "docs/quote-agent/13-stage-10-authenticated-application-api.md",
  stage9: "docs/quote-agent/12-stage-9-auth-business-access.md",
  roadmap: "docs/quote-agent/09-roadmap-to-launch.md",
  package: "package.json",
};

const entries = await Promise.all(
  Object.entries(paths).map(async ([name, path]) => [name, await readFile(path, "utf8")]),
);
const source = Object.fromEntries(entries);
const packageJson = JSON.parse(source.package);
let checks = 0;

function check(condition, message) {
  if (!condition) throw new Error(`Stage 10 application API check failed: ${message}`);
  checks += 1;
}

check(source.stage9.includes("Status: **approved by Norm on 24 August 2026**"), "Stage 9 approval must be recorded");
check(source.roadmap.includes("Stage 9: authentication and business access"), "roadmap must retain Stage 9");
check(source.roadmap.includes("Approved by Norm on 24 August 2026"), "roadmap must record Stage 9 approval");

for (const fragment of [
  "create table public.api_idempotency_keys",
  "primary key (business_id, actor_user_id, operation, idempotency_key)",
  "enable row level security",
  "force row level security",
  "revoke all on table public.api_idempotency_keys from public, anon, authenticated, service_role",
  "create or replace function public.api_upsert_customer",
  "create or replace function public.api_upsert_job",
  "create or replace function public.api_create_quote_version",
  "private.has_business_role(p_business_id, array['owner', 'admin', 'estimator'])",
  "private.claim_idempotency_key",
  "private.complete_idempotency_key",
  "p_document ->> 'quantitiesConfirmed' <> 'true'",
  "Pricing calculation did not pass deterministic validation",
  "Approved price-book version is required",
  "Accepted quotes cannot receive new versions",
  "pg_advisory_xact_lock",
  "'quantities_confirmed', true",
  "grant execute on function public.api_upsert_customer",
  "grant execute on function public.api_upsert_job",
  "grant execute on function public.api_create_quote_version",
]) {
  check(source.migration.toLowerCase().includes(fragment.toLowerCase()), `migration is missing ${fragment}`);
}

for (const functionName of ["api_upsert_customer", "api_upsert_job", "api_create_quote_version"]) {
  const definition = source.migration.match(new RegExp(`create or replace function public\\.${functionName}[\\s\\S]*?\\$\\$;`, "i"))?.[0] ?? "";
  check(/security definer/i.test(definition), `${functionName} must own its write boundary`);
  check(/set search_path = ''/i.test(definition), `${functionName} must pin an empty search path`);
  check(/caller_id uuid := auth\.uid\(\)/i.test(definition), `${functionName} must derive the caller from auth.uid()`);
}

check(!/create policy[\s\S]*api_idempotency_keys/i.test(source.migration), "idempotency ledger must have no client RLS policy");
check(source.denyMigration.includes("create policy api_idempotency_keys_deny_authenticated"), "ledger must have an explicit client-deny policy");
check(source.denyMigration.includes("as restrictive"), "ledger deny policy must be restrictive");
check(source.denyMigration.includes("using (false)"), "ledger deny policy must deny reads and row targeting");
check(source.denyMigration.includes("with check (false)"), "ledger deny policy must deny writes");
check(!/grant\s+(?:select|insert|update|delete)[\s\S]{0,100}api_idempotency_keys[\s\S]{0,100}authenticated/i.test(source.migration), "authenticated clients must have no ledger table grant");

for (const phrase of [
  "Owner can create a customer",
  "Admin can create a customer",
  "Estimator can create a customer",
  "Viewer remains read-only",
  "Cross-tenant customer write fails",
  "Duplicate quote button tap replays the saved response",
  "Tampered total is rejected atomically",
  "Tampered price-book version is rejected atomically",
  "Unconfirmed quantities cannot be calculated or saved",
  "PostgreSQL reproduces the pricing-v1 input hash exactly",
]) {
  check(source.databaseTest.includes(phrase), `pgTAP test is missing: ${phrase}`);
}
check(/select plan\(47\);/i.test(source.databaseTest), "pgTAP plan must cover 47 checks");

for (const fragment of [
  '"customer", "job", "quote-version"',
  "parseIdempotencyKey",
  "maximumBytes = 256_000",
  "api_upsert_customer",
  "api_upsert_job",
  "api_create_quote_version",
  '"42501"',
  '"22023"',
  '"23505"',
  '"55000"',
  '"API_UNAVAILABLE"',
]) {
  check(source.api.includes(fragment), `API library is missing ${fragment}`);
}
check(/client:\s*SupabaseClient/.test(source.serverAuth), "verified auth context must return its user-scoped client");
check(/requestedBusinessId:\s*businessId/.test(source.endpoint), "endpoint must verify the body business before the RPC");
check(/client:\s*authContext\.client/.test(source.endpoint), "endpoint must call RPCs with the verified user client");
check(/request\.headers\.get\("idempotency-key"\)/.test(source.endpoint), "endpoint must require the idempotency header");
check(/Cache-Control": "no-store"/.test(source.endpoint), "write responses must not be cached");
check(/path:\s*"\/api\/application\/:resource"/.test(source.endpoint), "endpoint must expose the channel-neutral path");
check(/method:\s*"POST"/.test(source.endpoint), "endpoint must be POST only");
check(!/service.?role/i.test(source.api + source.endpoint + source.serverAuth), "Stage 10 runtime must not reference a service-role key");

for (const phrase of [
  "requires a UUID idempotency key",
  "customer calls use the authenticated RPC contract",
  "job calls preserve the selected business boundary",
  "quote calls send saved pricing input to one transactional RPC",
  "unexpected database errors become a user-safe availability error",
]) {
  check(source.unitTest.includes(phrase), `unit tests are missing: ${phrase}`);
}

check(packageJson.scripts?.["test:application-api"] === "node --test test/application-api.test.ts", "package must expose application API unit tests");
check(packageJson.scripts?.["test:database:stage10"] === "node scripts/verify-stage10-application-api.mjs", "package must expose Stage 10 verification");
check(packageJson.scripts?.test?.includes("test:application-api"), "full tests must include application API tests");
check(packageJson.scripts?.["test:database"]?.includes("test:database:stage10"), "database tests must include Stage 10 verification");

for (const phrase of [
  "Status: **built, migrated and tested; awaiting Norm's Stage 10 approval**",
  "20260824025905_stage10_authenticated_application_api",
  "47/47",
  "12/12",
  "Stage 11 must not begin",
]) {
  check(source.runbook.includes(phrase), `Stage 10 runbook is missing: ${phrase}`);
}

console.log(`Stage 10 authenticated application API passed ${checks} checks.`);
