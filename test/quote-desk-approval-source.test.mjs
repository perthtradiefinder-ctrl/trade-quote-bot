import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

test("contractor signoff is an opt-in, immutable, tenant-scoped database gate", () => {
  const migration = read("supabase/migrations/20261021081000_quote_desk_contractor_approval_gate.sql");
  for (const required of [
    "create table public.quote_delivery_controls",
    "create table public.quote_contractor_approvals",
    "force row level security",
    "private.has_business_role",
    "api_enable_contractor_quote_gate",
    "api_approve_contractor_quote",
    "gate_contractor_approval_on_response_link",
    "gate_contractor_approval_on_legacy_acceptance_link",
    "gate_contractor_approval_on_email_delivery",
    "current_version_number=v.version_number",
    "approved_by_user_id",
    "contractor_gate_enabled",
  ]) assert.ok(migration.includes(required), "Approval SQL missing: " + required);
  assert.doesNotMatch(migration, /grant (insert|update|delete) on public.quote_contractor_approvals to authenticated/i);
});

test("customer-facing actions fail closed without a matching contractor approval", () => {
  const approval = read("src/features/quote-desk/approval.ts");
  const detail = read("src/pages/QuoteDetailPage.tsx");
  const exportCode = read("src/features/quotes/customer-quote-export.ts");
  const response = read("src/features/quotes/customer-response.ts");
  assert.match(approval, /!enabled \|\| !approval \|\| approval.quoteVersionId !== quoteVersionId/);
  assert.match(detail, /gate\.approval\?\.quoteVersionId === detail\.version\.id/);
  assert.match(detail, /const exportBlocked = !totalsMatch \|\| !approved/);
  assert.match(detail, /approved && detail\.quote\.status/);
  for (const operation of ["downloadCustomerQuotePdf", "downloadCustomerQuoteJpeg", "shareCustomerQuoteFiles"]) {
    assert.match(exportCode, new RegExp("export async function " + operation + "[\\s\\S]*?assertApprovedForCustomerDelivery"));
  }
  assert.match(response, /prepareCustomerResponseLink[^\n]*\n  await assertApprovedForCustomerDelivery/);
});

test("signoff is an explicit human action after storing the immutable PDF", () => {
  const component = read("src/features/quote-desk/QuoteApprovalCard.tsx");
  assert.match(component, /scopeConfirmed: scope/);
  assert.match(component, /pricingConfirmed: price/);
  assert.match(component, /termsConfirmed: terms/);
  assert.match(component, /await ensureCustomerQuotePdf\(businessId, versionId\)/);
  assert.match(component, /await approveContractorQuote/);
  assert.match(read("src/pages/QuoteDetailPage.tsx"), /canApprove=\{role === "owner"/);
});
