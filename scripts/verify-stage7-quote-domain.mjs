import { readFile } from "node:fs/promises";

const [migration, indexMigration, databaseTest, repository, repositoryTest, quoteUi, specification] = await Promise.all([
  readFile("supabase/migrations/20260824012137_stage7_quote_domain.sql", "utf8"),
  readFile("supabase/migrations/20260824012150_stage7_quote_fk_indexes.sql", "utf8"),
  readFile("supabase/tests/202608240011_stage7_quote_domain.test.sql", "utf8"),
  readFile("lib/quote-repository.ts", "utf8"),
  readFile("test/quote-repository.test.ts", "utf8"),
  readFile("src/pages/NewQuotePage.tsx", "utf8"),
  readFile("docs/quote-agent/08-stage-7-quote-domain.md", "utf8"),
]);

for (const table of [
  "customers",
  "jobs",
  "quotes",
  "quote_versions",
  "quote_version_lines",
  "quote_acceptances",
]) {
  if (!new RegExp(`create table public\\.${table}`, "i").test(migration)) {
    throw new Error(`Stage 7 migration is missing ${table}`);
  }
}

const migrationChecks = [
  ["tenant price-book version foreign key", /foreign key \(business_id, price_book_item_id, price_book_version_number\)/i],
  ["quote version pricing snapshot foreign key", /foreign key \(business_id, pricing_calculation_snapshot_id\)/i],
  ["immutable quote documents", /quote_versions_immutable[\s\S]+quote_version_lines_immutable[\s\S]+quote_acceptances_immutable/i],
  ["forced RLS", /quote_acceptances force row level security/i],
  ["members are read only", /grant select on table public\.customers[\s\S]+to authenticated/i],
  ["trusted append-only versions", /grant select, insert on table public\.quote_versions, public\.quote_version_lines/i],
  ["trusted pricing context RPC", /function public\.get_business_quote_context/i],
  ["transactional quote RPC", /function public\.persist_quote_draft/i],
  ["service role gate", /current_user <> 'service_role'/i],
  ["approved version check", /Quote line does not match its approved price-book version/i],
  ["line total reconciliation", /Quote line totals do not reconcile with the calculation/i],
  ["accepted quote freeze", /Accepted quotes cannot receive new versions/i],
  ["acceptance RPC", /function public\.accept_quote_version/i],
  ["audit events", /quote\.version_created[\s\S]+quote\.accepted/i],
];

for (const [description, pattern] of migrationChecks) {
  if (!pattern.test(migration)) throw new Error(`Stage 7 migration check failed: ${description}`);
}

if (!/select plan\(58\);/i.test(databaseTest)) {
  throw new Error("Stage 7 pgTAP plan must contain 58 checks.");
}

for (const index of [
  "quote_versions_business_snapshot_idx",
  "quote_version_lines_business_price_version_idx",
  "quote_acceptances_business_quote_idx",
  "quote_acceptances_business_version_idx",
]) {
  if (!indexMigration.includes(index)) throw new Error(`Stage 7 covering index is missing: ${index}`);
}

for (const phrase of [
  "Cross-business price-book versions are rejected",
  "Accepted quotes cannot be silently recalculated",
  "Anonymous quote access is denied",
]) {
  if (!databaseTest.includes(phrase)) throw new Error(`Stage 7 pgTAP coverage is missing: ${phrase}`);
}

for (const phrase of [
  "SUPABASE_SERVICE_ROLE_KEY",
  "get_business_quote_context",
  "persist_quote_draft",
  "Pricing calculation business does not match",
]) {
  if (!repository.includes(phrase)) throw new Error(`Stage 7 repository is missing: ${phrase}`);
}

if (!/tests 7|test\(/i.test(repositoryTest)) {
  throw new Error("Stage 7 quote repository tests are missing.");
}

for (const [description, pattern] of [
  ["confirmed quantities gate exists", /quantitiesConfirmed/],
  ["deterministic pricing API is called", /await calculateQuote\(input\)/],
  ["pricing version is checked before persistence", /calculationVersion !== "pricing-v2"/],
  ["quote version persistence is called", /createQuoteVersion\(\{/],
  ["verified calculation is passed to persistence", /createQuoteVersion\(\{[\s\S]+calculation,/],
]) {
  if (!pattern.test(quoteUi)) throw new Error(`Current quote workflow check failed: ${description}`);
}

for (const phrase of [
  "service-role-only",
  "Confirm & Calculate",
  "stores no quote",
  "cannot receive another version",
]) {
  if (!specification.includes(phrase)) throw new Error(`Stage 7 specification is missing: ${phrase}`);
}

console.log("Stage 7 quote domain check passed.");
