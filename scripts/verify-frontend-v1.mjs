import { readFile } from "node:fs/promises";

const files = await Promise.all([
  readFile("package.json", "utf8"),
  readFile("src/lib/supabase.ts", "utf8"),
  readFile("src/features/auth/AuthProvider.tsx", "utf8"),
  readFile("src/features/business/BusinessProvider.tsx", "utf8"),
  readFile("src/pages/NewQuotePage.tsx", "utf8"),
  readFile("src/pages/QuoteDetailPage.tsx", "utf8"),
  readFile("src/lib/data.ts", "utf8"),
  readFile("netlify/quickquote-functions/calculate-quote.mts", "utf8"),
  readFile("netlify/quickquote-functions/extract-job.mts", "utf8"),
  readFile("netlify.toml", "utf8"),
  readFile("src/App.tsx", "utf8"),
  readFile("src/pages/QuoteBuilderPage.tsx", "utf8"),
  readFile("src/pages/MakeoverPage.tsx", "utf8"),
  readFile("src/pages/DashboardPage.tsx", "utf8"),
  readFile("src/components/ui.tsx", "utf8"),
  readFile("public/assets/makquote-reference-lockup.svg", "utf8"),
]);

const [pkg, supabaseClient, auth, business, wizard, quoteDetail, data, pricingFunction, extractFunction, netlify, app, quoteBuilder, makeover, dashboard, ui, makquoteLogo] = files;

for (const dependency of ["react", "vite", "@supabase/supabase-js", "tailwindcss"]) {
  if (!pkg.includes(`\"${dependency}\"`)) throw new Error(`Frontend dependency missing: ${dependency}`);
}
if (!supabaseClient.includes("VITE_SUPABASE_PUBLISHABLE_KEY")) throw new Error("Browser client must use the Supabase publishable key");
if (/VITE_SUPABASE_SERVICE_ROLE_KEY/.test(supabaseClient)) throw new Error("Service-role key must never be exposed to Vite");
if (!auth.includes("signInWithPassword") || !auth.includes("onAuthStateChange")) throw new Error("Supabase auth lifecycle is incomplete");
if (!business.includes("business_members") || !business.includes("businessId")) throw new Error("Multi-business tenant context is missing");

for (const phrase of ["calculatePavingQuantities", "roadbaseCompactionFactorBasisPoints", "roadbaseLooseDensityTonnesPerM3", "beddingCompactionFactorBasisPoints", "I confirm these site quantities", "Paver waste and full-pack rounding are resolved in Materials", "confirmedMaterialSelectionReady", "paverPurchasePlan", "MissingMaterialApproval", "pricing-v2", "Gross margin", "Default markup"]) {
  if (!wizard.includes(phrase)) throw new Error(`Quote wizard safety contract missing: ${phrase}`);
}
if (!wizard.includes("setQuantitiesConfirmed(false)")) throw new Error("Changing measurements must invalidate quantity confirmation");
if (!wizard.includes("quantitiesConfirmed: true") && !data.includes("quantitiesConfirmed: true")) throw new Error("Quote persistence must assert confirmed quantities");
if (!data.includes("api_upsert_customer") || !data.includes("api_upsert_job") || !data.includes("api_create_quote_version_v3")) throw new Error("Frontend writes must use the secured Supabase RPCs");
if (!data.includes('/api/calculate-quote')) throw new Error("Browser pricing must use the deterministic server endpoint");
if (!data.includes('/api/extract-job')) throw new Error("Browser intake extraction must use the authenticated server endpoint");
if (!pricingFunction.includes('from "../../lib/pricing.ts"') || !pricingFunction.includes("calculateQuote")) throw new Error("Netlify pricing endpoint must use the canonical deterministic engine");
if (!pricingFunction.includes("export async function handler") || !pricingFunction.includes("statusCode") || !pricingFunction.includes("JSON.stringify")) throw new Error("Netlify pricing endpoint must return Lambda-compatible JSON responses");
if (!extractFunction.includes('from "../../lib/intake-measurements.ts"') || !extractFunction.includes('from "../../lib/intake-service.ts"')) throw new Error("Netlify intake endpoint must use the canonical deterministic extraction helpers");
if (!extractFunction.includes("OPENAI_API_KEY") || !extractFunction.includes("export async function handler") || !extractFunction.includes("statusCode")) throw new Error("Netlify intake endpoint must keep its authenticated AI extraction route with Lambda-compatible responses");
if (!netlify.includes('directory = "netlify/quickquote-functions"') || !netlify.includes('publish = "dist"') || !netlify.includes('command = "npm run build"')) throw new Error("Netlify must deploy the MakQuote build and channel-neutral functions");
if (!netlify.includes('from = "/api/calculate-quote"') || !netlify.includes('from = "/api/extract-job"')) throw new Error("Netlify must route MakQuote API paths to their functions before the SPA fallback");
if (/telegram-webhook/.test(netlify)) throw new Error("Legacy Telegram function must not be deployed");

const customerPreview = quoteDetail.slice(quoteDetail.indexOf("function CustomerPreview"));
for (const privateField of ["gross_profit", "grossProfit", "total_cost", "totalCost", "gross_margin", "grossMargin", "casual Level", "compactor hire"]) {
  if (customerPreview.includes(privateField)) throw new Error(`Customer preview exposes internal field: ${privateField}`);
}
if (!customerPreview.includes("groupCustomerPricingLines")) throw new Error("Customer preview must group private costing lines into customer-facing scope groups");
if (!customerPreview.includes("detail.version.exclusions")) throw new Error("Customer preview must render saved exclusions");

for (const protectedPhrase of ["Commercial facts are protected", "cannot be edited", "showDepositAndBalance"]) {
  if (!quoteBuilder.includes(protectedPhrase)) throw new Error(`Quote Builder protection missing: ${protectedPhrase}`);
}
if (!makeover.includes("Approve for quote") || !makeover.includes("approveJobMakeover") || !makeover.includes("visual only")) throw new Error("Paver Makeover must require explicit approval and remain visual-only");


for (const brokenHero of ["/assets/makquote-dashboard-logo.jpg", "/assets/makquote-mq-logo.svg", "/assets/makquote-full-logo.svg"]) {
  if (dashboard.includes(brokenHero) || ui.includes(brokenHero)) throw new Error(`MakQuote logo must not render obsolete broken asset: ${brokenHero}`);
}
for (const phrase of ["MakQuoteLogoLockup", "showPaving", "MEASURE. VISUALISE. COST. QUOTE.", "PAVING"]) {
  if (!dashboard.includes(phrase)) throw new Error(`Dashboard hero contract missing: ${phrase}`);
}
for (const phrase of ["/assets/makquote-reference-lockup.svg", "MakQuote - MEASURE. VISUALISE. COST. QUOTE.", "object-contain"]) {
  if (!ui.includes(phrase)) throw new Error(`Shared MakQuote lockup contract missing: ${phrase}`);
}
for (const phrase of ["MAKQUOTE", "MEASURE. VISUALISE. COST. QUOTE.", "mq-word-orange", "mq-mark-orange"]) {
  if (!makquoteLogo.includes(phrase)) throw new Error(`MakQuote reference logo asset contract missing: ${phrase}`);
}

for (const route of ["customers", "customers/:customerId", "customers/:customerId/jobs/new", "jobs/:jobId", "quotes/new", "quotes/:quoteId", "quote-builder", "makeover", "branding", "price-book", "settings"]) {
  if (!app.includes(route)) throw new Error(`MakQuote route missing: ${route}`);
}

console.log("MakQuote Paving V1 frontend safety verification passed.");
