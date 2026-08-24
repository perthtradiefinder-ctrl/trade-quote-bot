import { readFile } from "node:fs/promises";

const files = await Promise.all([
  readFile("package.json", "utf8"),
  readFile("src/lib/supabase.ts", "utf8"),
  readFile("src/features/auth/AuthProvider.tsx", "utf8"),
  readFile("src/features/business/BusinessProvider.tsx", "utf8"),
  readFile("src/pages/QuoteWizardPage.tsx", "utf8"),
  readFile("src/pages/QuoteDetailPage.tsx", "utf8"),
  readFile("src/lib/data.ts", "utf8"),
  readFile("netlify/quickquote-functions/calculate-quote.mts", "utf8"),
  readFile("netlify.toml", "utf8"),
  readFile("src/App.tsx", "utf8"),
]);

const [pkg, supabaseClient, auth, business, wizard, quoteDetail, data, pricingFunction, netlify, app] = files;

for (const dependency of ["react", "vite", "@supabase/supabase-js", "tailwindcss"]) {
  if (!pkg.includes(`\"${dependency}\"`)) throw new Error(`Frontend dependency missing: ${dependency}`);
}

if (!supabaseClient.includes("VITE_SUPABASE_PUBLISHABLE_KEY")) throw new Error("Browser client must use the Supabase publishable key");
if (/VITE_SUPABASE_SERVICE_ROLE_KEY/.test(supabaseClient)) throw new Error("Service-role key must never be exposed to Vite");
if (!auth.includes("signInWithPassword") || !auth.includes("onAuthStateChange")) throw new Error("Supabase auth lifecycle is incomplete");
if (!business.includes("business_members") || !business.includes("businessId")) throw new Error("Multi-business tenant context is missing");

for (const phrase of [
  "calculatePavingQuantities",
  "roadbaseCompactionFactorBasisPoints",
  "roadbaseLooseDensityTonnesPerM3",
  "beddingCompactionFactorBasisPoints",
  "Confirmed base quantities",
  "Price-book waste is applied later",
  "Gross margin",
  "Default markup",
]) {
  if (!wizard.includes(phrase)) throw new Error(`Quote wizard safety contract missing: ${phrase}`);
}

if (!data.includes('api_upsert_customer') || !data.includes('api_upsert_job') || !data.includes('api_create_quote_version_v2')) {
  throw new Error("Frontend writes must use the secured Supabase RPCs");
}
if (!pricingFunction.includes('from "../../lib/pricing.ts"') || !pricingFunction.includes("calculateQuote")) {
  throw new Error("Netlify pricing endpoint must use the canonical deterministic engine");
}
if (!netlify.includes('functions = "netlify/quickquote-functions"') || !netlify.includes('publish = "dist"')) {
  throw new Error("Netlify must deploy the QuickQuote frontend and channel-neutral functions");
}
if (/telegram-webhook/.test(netlify)) throw new Error("Legacy Telegram function must not be deployed");

const customerPreview = quoteDetail.slice(quoteDetail.indexOf("function CustomerPreview"));
for (const privateField of ["gross_profit", "grossProfit", "total_cost", "totalCost", "gross_margin", "grossMargin"]) {
  if (customerPreview.includes(privateField)) throw new Error(`Customer preview exposes internal field: ${privateField}`);
}

for (const route of ["customers", "quotes/new", "quotes/:quoteId", "price-book", "settings"]) {
  if (!app.includes(route)) throw new Error(`QuickQuote route missing: ${route}`);
}

console.log("QuickQuote frontend V1 safety verification passed.");
