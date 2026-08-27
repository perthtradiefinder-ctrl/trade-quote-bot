import { readFile } from "node:fs/promises";

const [sendQuote, publicQuote, publicPage, quoteDetail, app, pdf] = await Promise.all([
  readFile("netlify/quickquote-functions/send-quote.mts", "utf8"),
  readFile("netlify/quickquote-functions/public-quote.mts", "utf8"),
  readFile("src/pages/PublicQuotePage.tsx", "utf8"),
  readFile("src/pages/QuoteDetailPage.tsx", "utf8"),
  readFile("src/App.tsx", "utf8"),
  readFile("lib/customer-quote-pdf.ts", "utf8"),
]);

for (const phrase of [
  "api_get_quote_document_bundle",
  "api_register_quote_pdf",
  "api_prepare_quote_delivery",
  "api_complete_quote_delivery",
  "api_fail_quote_delivery",
  "RESEND_API_KEY",
  "QUOTE_EMAIL_FROM",
  "SUPABASE_SECRET_KEY",
  '"Idempotency-Key"',
  "renderCustomerQuotePdf",
  "quickquote-quote-pdfs",
]) {
  if (!sendQuote.includes(phrase)) throw new Error(`Gate 4 send function contract missing: ${phrase}`);
}

if (/VITE_[A-Z0-9_]*(SECRET|SERVICE_ROLE|RESEND)/.test(sendQuote)) {
  throw new Error("Gate 4 server secrets must never use VITE_ variables");
}
if (!sendQuote.includes("deriveRawToken") || !sendQuote.includes("createHmac")) {
  throw new Error("Secure link token must be secret-derived and stable across idempotent retries");
}
if (!sendQuote.includes("sha256Checksum") || !sendQuote.includes("byteSize")) {
  throw new Error("Existing immutable PDFs must be checksum/size verified before reuse");
}

for (const phrase of [
  "api_get_public_quote_by_token",
  "createSignedUrl",
  "customerSafePayload",
  "groupCustomerQuoteLines",
  'cache-control": "no-store',
]) {
  if (!publicQuote.includes(phrase)) throw new Error(`Gate 4 public quote contract missing: ${phrase}`);
}
if (publicQuote.includes("bundle: result.bundle")) {
  throw new Error("Public quote endpoint must not expose the raw immutable bundle with internal line detail");
}

if (!app.includes('path="/q/:token"') || !app.includes("PublicQuotePage")) {
  throw new Error("Secure public customer quote route is missing");
}
if (!publicPage.includes("/api/public-quote?token=") || !publicPage.includes("Download PDF quote")) {
  throw new Error("Public customer quote page is not wired to secure quote/PDF delivery");
}
if (/Gross profit|Gross margin|Cost ex GST|total_cost|gross_profit|gross_margin/.test(publicPage)) {
  throw new Error("Public customer quote page exposes internal profitability fields");
}

for (const phrase of ["/api/send-quote", "idempotencyKey", "quoteVersionId", "Customer delivery"]) {
  if (!quoteDetail.includes(phrase)) throw new Error(`Estimator quote delivery UI missing: ${phrase}`);
}
if (!quoteDetail.includes("Customer response actions belong to Gate 5")) {
  throw new Error("Gate 4 must not silently implement Gate 5 customer response behavior");
}

for (const forbidden of ["grossProfit", "grossMargin", "totalCostCents", "unitCostCents"]) {
  if (pdf.includes(forbidden)) throw new Error(`Customer PDF renderer must not consume internal profitability data: ${forbidden}`);
}
if (!pdf.includes("groupedTotal !== Number(bundle.calculation.totalCentsIncGst)")) {
  throw new Error("Customer PDF must fail closed if grouped lines do not match immutable saved total");
}

console.log("QuickQuote Gate 4 delivery safety verification passed.");
