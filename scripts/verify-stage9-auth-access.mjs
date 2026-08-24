import { readFile } from "node:fs/promises";

const paths = {
  migration: "supabase/migrations/202608240013_stage9_auth_business_access.sql",
  databaseTest: "supabase/tests/202608240013_stage9_auth_business_access.test.sql",
  authAccess: "lib/auth-access.ts",
  serverAuth: "lib/server-auth.ts",
  supabaseClients: "lib/supabase-clients.ts",
  endpoint: "netlify/quickquote-functions/auth-context.mts",
  netlifyConfig: "netlify.toml",
  unitTest: "test/auth-access.test.ts",
  runbook: "docs/quote-agent/12-stage-9-auth-business-access.md",
  checklist: "docs/quote-agent/11-v1-release-acceptance-checklist.md",
  workflow: "docs/quote-agent/stage-8/product-workflow.json",
  package: "package.json",
  env: ".env.example",
};

const entries = await Promise.all(
  Object.entries(paths).map(async ([name, path]) => [name, await readFile(path, "utf8")]),
);
const source = Object.fromEntries(entries);
const packageJson = JSON.parse(source.package);
const workflow = JSON.parse(source.workflow);
let checks = 0;

function check(condition, message) {
  if (!condition) throw new Error(`Stage 9 auth-access check failed: ${message}`);
  checks += 1;
}

check(workflow.status === "approved", "Stage 8 approval must be complete before Stage 9");
const acceptanceDecision = workflow.decisionGate.find(
  (decision) => decision.id === "online_customer_acceptance",
);
check(acceptanceDecision?.status === "approved", "online customer acceptance must be approved");
check(acceptanceDecision?.approvedBy === "Norm", "online acceptance must be approved by Norm");
check(source.checklist.includes("- [x] `REL-009`"), "release checklist must record online acceptance approval");
for (const id of ["REL-020", "REL-021", "REL-022", "REL-023", "REL-024"]) {
  check(source.checklist.includes(`- [x] \`${id}\``), `${id} must record the completed Stage 9 test gate`);
}
check(source.checklist.includes("- [ ] `REL-025`"), "frontend bundle secret scanning must remain open until the frontend exists");

for (const fragment of [
  "create or replace function public.get_my_active_business_memberships()",
  "security invoker",
  "set search_path = ''",
  "member.user_id = (select auth.uid())",
  "member.status = 'active'",
  "business.status = 'active'",
  "revoke all on function public.get_my_active_business_memberships() from public, anon",
  "grant execute on function public.get_my_active_business_memberships() to authenticated",
]) {
  check(source.migration.toLowerCase().includes(fragment.toLowerCase()), `migration is missing ${fragment}`);
}
check(!/security\s+definer/i.test(source.migration), "membership RPC must not bypass RLS");
check(!/\([^)]*(?:user_id|business_id)[^)]*\)/i.test(source.migration.match(/function\s+public\.get_my_active_business_memberships[\s\S]*?returns/i)?.[0] ?? ""), "membership RPC must take no identity parameters");

for (const phrase of [
  "Signed-out callers cannot execute the membership RPC",
  "A multi-business user receives both active memberships",
  "Changing a requested business ID cannot reveal an unowned business",
  "Membership RPC accepts no caller-supplied user or business identifier",
  "Suspended businesses are excluded",
  "Disabled memberships are excluded",
  "The second owner cannot reveal the first business by ID",
]) {
  check(source.databaseTest.includes(phrase), `pgTAP test is missing: ${phrase}`);
}
check(/select plan\(18\);/i.test(source.databaseTest), "pgTAP plan must cover eighteen checks");

check(/signInWithOtp/.test(source.authAccess), "passwordless sign-in must use signInWithOtp");
check(/shouldCreateUser:\s*false/.test(source.authAccess), "login must not create uninvited users");
check(/verifyOtp/.test(source.authAccess), "six-digit OTP verification must be supported");
check(/get_my_active_business_memberships/.test(source.authAccess), "memberships must use the no-argument RPC");
check(/reason:\s*"expired"/.test(source.authAccess), "expired sessions must route to login");
check(/kind:\s*"select_business"/.test(source.authAccess), "multi-business users must receive a selector decision");
check(/kind:\s*"forbidden_business"/.test(source.authAccess), "tampered business selections must fail closed");

check(/auth\.getUser\(accessToken\)/.test(source.serverAuth), "server must verify the supplied access token");
check(/BUSINESS_FORBIDDEN/.test(source.serverAuth), "server boundary must expose a bounded cross-tenant denial");
check(/readBearerToken/.test(source.serverAuth), "server boundary must require bearer authentication");
check(/requiresBusinessSelection/.test(source.serverAuth), "server boundary must preserve multi-business selection");

check(/flowType:\s*"pkce"/.test(source.supabaseClients), "browser client must use PKCE");
check(/persistSession:\s*true/.test(source.supabaseClients), "browser client must persist sessions");
check(/autoRefreshToken:\s*true/.test(source.supabaseClients), "browser client must refresh active sessions");
check(/persistSession:\s*false/.test(source.supabaseClients), "server client must not persist user sessions");
check(/Authorization:\s*`Bearer \$\{accessToken\}`/.test(source.supabaseClients), "server data calls must carry the verified user token");

check(/request\.headers\.get\("authorization"\)/.test(source.endpoint), "protected endpoint must read the authorization header");
check(/Cache-Control": "no-store"/.test(source.endpoint), "auth context responses must not be cached");
check(/AuthBoundaryError/.test(source.endpoint), "protected endpoint must map bounded auth errors");
check(/path:\s*"\/api\/auth\/context"/.test(source.endpoint), "protected endpoint must use the locked application path");
check(/method:\s*"GET"/.test(source.endpoint), "auth context endpoint must be read-only");
check(!/service.?role/i.test(source.authAccess + source.serverAuth + source.supabaseClients + source.endpoint), "runtime auth code must not reference a service-role key");
check(!/user_metadata/i.test(source.authAccess + source.serverAuth + source.supabaseClients + source.endpoint + source.migration), "authorization must not trust user metadata");
check(/directory\s*=\s*"netlify\/quickquote-functions"/.test(source.netlifyConfig), "Netlify must deploy only QuickQuote functions");
check(/NODE_VERSION\s*=\s*"22"/.test(source.netlifyConfig), "Netlify must use a supported Node 22 runtime");
check(!/telegram/i.test(source.netlifyConfig), "Netlify configuration must have no Telegram route or dependency");

for (const phrase of [
  "prevents automatic sign-up",
  "expired sessions return to login cleanly",
  "multiple businesses require an explicit selector choice",
  "tampered requested business ID is forbidden",
  "invalid server sessions fail before membership lookup",
  "server business context rejects cross-tenant request tampering",
]) {
  check(source.unitTest.includes(phrase), `unit tests are missing: ${phrase}`);
}

check(packageJson.dependencies?.["@supabase/supabase-js"] === "2.112.3", "supabase-js must be pinned to 2.112.3");
check(packageJson.dependencies?.["@netlify/functions"] === "6.0.0", "Netlify Functions must be pinned to the audited current version");
check(packageJson.scripts?.["test:auth-access"] === "node --test test/auth-access.test.ts", "package must expose focused auth tests");
check(packageJson.scripts?.["test:database:stage9"] === "node scripts/verify-stage9-auth-access.mjs", "package must expose Stage 9 verification");
check(packageJson.scripts?.test?.includes("test:auth-access"), "full tests must include Stage 9 auth tests");
check(packageJson.scripts?.test?.includes("test:database"), "full tests must retain database verification");

for (const name of [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
]) {
  check(source.env.includes(`${name}=`), `.env.example is missing ${name}`);
}
check(!/SERVICE_ROLE\s*=/.test(source.env), ".env.example must not invite a service-role secret");

for (const phrase of [
  "Status: **built and tested; awaiting Norm's Stage 9 approval**",
  "auth.getUser(accessToken)",
  "security invoker",
  "Stage 10 must not begin",
  "The focused TypeScript suite passes 15/15",
  "zero known production vulnerabilities",
]) {
  check(source.runbook.includes(phrase), `Stage 9 runbook is missing: ${phrase}`);
}

console.log(`Stage 9 authentication and business access passed ${checks} checks.`);
