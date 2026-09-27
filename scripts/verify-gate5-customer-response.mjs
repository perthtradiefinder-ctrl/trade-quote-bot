import { readFile } from "node:fs/promises";

const [migration, indexMigration, databaseTest, contract, client, page, quoteDetail, app, handler] = await Promise.all([
  readFile("supabase/migrations/20260909161417_gate5_customer_response.sql", "utf8"),
  readFile("supabase/migrations/20260909162027_gate5_customer_response_fk_indexes.sql", "utf8"),
  readFile("supabase/tests/20260909153100_gate5_customer_response.test.sql", "utf8"),
  readFile("lib/customer-response.ts", "utf8"),
  readFile("src/features/quotes/customer-response.ts", "utf8"),
  readFile("src/pages/CustomerResponsePage.tsx", "utf8"),
  readFile("src/pages/QuoteDetailPage.tsx", "utf8"),
  readFile("src/App.tsx", "utf8"),
  readFile("netlify/quickquote-functions/customer-response.mts", "utf8"),
]);

for (const index of ["quote_customer_responses_business_token_idx", "quote_customer_responses_business_acceptance_idx"]) {
  if (!indexMigration.includes(index)) throw new Error(`Gate 5 covering index missing: ${index}`);
}

for (const table of ["quote_customer_response_tokens", "quote_customer_responses"]) {
  if (!migration.includes(`alter table public.${table} force row level security`)) {
    throw new Error(`${table} must force RLS`);
  }
}
for (const response of ["accept", "decline", "question"]) {
  if (!migration.includes(`'${response}'`)) throw new Error(`Gate 5 response missing: ${response}`);
}
for (const invariant of [
  "quote_version_id",
  "quote_acceptances",
  "api_prepare_customer_response_link",
  "service_get_customer_quote_response_by_token",
  "service_respond_to_customer_quote_by_token",
  "Idempotency key does not match this response",
  "Quote versions, lines and acceptances are immutable",
]) {
  if (!migration.includes(invariant) && !databaseTest.includes(invariant)) {
    throw new Error(`Gate 5 invariant missing: ${invariant}`);
  }
}

const forbiddenPublicFields = [
  "itemCode", "sku", "priceBookVersionNumber", "unitCostCentsExGst", "lineCostCentsExGst",
  "totalCostCentsExGst", "grossProfitCentsExGst", "grossMarginBasisPoints", "markupBasisPoints",
];
for (const field of forbiddenPublicFields) {
  if (!contract.includes(`"${field}"`)) throw new Error(`Public safety deny-list missing: ${field}`);
  if (page.includes(`.${field}`)) throw new Error(`Customer page renders forbidden field: ${field}`);
}
if (!contract.includes("lineTotal !== bundle.calculation.totalCentsIncGst")) {
  throw new Error("Public bundle must reconcile saved lines to the immutable total");
}
if (!client.includes("ensureCustomerQuotePdf") || !client.includes("api_prepare_customer_response_link")) {
  throw new Error("Customer link must be prepared only after the immutable PDF exists");
}
if (!client.includes("url.hash") && !contract.includes("url.hash")) {
  throw new Error("Raw customer tokens must remain in URL fragments");
}
if (!handler.includes('env("SUPABASE_SECRET_KEY")') || handler.includes("SUPABASE_SECTET_KEY") || /VITE_SUPABASE_SECRET_KEY|VITE_SUPABASE_SERVICE_ROLE/.test(handler)) {
  throw new Error("Service-role credentials must remain server-only");
}
if (handler.includes("p_total") || handler.includes("p_cost") || handler.includes("p_markup") || handler.includes("p_margin")) {
  throw new Error("Customer response endpoint must not accept financial values");
}
if (!page.includes("exact quote version") || !page.includes("Confirm acceptance") || !page.includes("Confirm decline") || !page.includes("Send question")) {
  throw new Error("Customer response page must identify the exact version and expose all three responses");
}
if (!quoteDetail.includes("prepareCustomerResponseLink") || !quoteDetail.includes("listQuoteCustomerResponses")) {
  throw new Error("Estimator quote detail must issue links and display permanent response evidence");
}
if (!app.includes('path="/customer-quote"')) throw new Error("Public customer response route is missing");

const planned = Number(databaseTest.match(/select plan\((\d+)\)/)?.[1] ?? 0);
const assertions = databaseTest.match(/^select (?:has_|is\(|ok\(|lives_ok|throws_ok)/gm)?.length ?? 0;
if (planned !== assertions) throw new Error(`pgTAP plan ${planned} does not match ${assertions} assertions`);

console.log("QuickQuote Gate 5 customer-response safety verification passed.");
