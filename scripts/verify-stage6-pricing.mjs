import { readFile } from 'node:fs/promises';

const [engine, tests, migration, databaseTest, settingsMigration, settingsTest, webhook, specification] = await Promise.all([
  readFile('lib/pricing.ts', 'utf8'),
  readFile('test/pricing.test.ts', 'utf8'),
  readFile('supabase/migrations/20260823223418_stage6_pricing_calculation_snapshots.sql', 'utf8'),
  readFile('supabase/tests/202608240009_stage6_pricing_calculation_snapshots.test.sql', 'utf8'),
  readFile('supabase/migrations/20260823223450_stage6_business_pricing_settings.sql', 'utf8'),
  readFile('supabase/tests/202608240010_stage6_business_pricing_settings.test.sql', 'utf8'),
  readFile('netlify/functions/telegram-webhook.mts', 'utf8'),
  readFile('docs/quote-agent/07-stage-6-pricing-engine.md', 'utf8'),
]);

const engineChecks = [
  ['engine is explicitly versioned', /PRICING_ENGINE_VERSION = "pricing-v2"/i],
  ['quantity scale is integer hundred-thousandths', /QUANTITY_SCALE = 100_000n/i],
  ['basis points are integer scaled', /BASIS_POINT_SCALE = 10_000n/i],
  ['half-up rounding helper exists', /function divideRoundHalfUp/i],
  ['quantity input must be a string', /quantity: string;/i],
  ['fixed sell mode exists', /"fixed_sell"/i],
  ['cost plus mode exists', /"cost_plus"/i],
  ['waste adjusts cost quantity', /costQuantityMicrounits[\s\S]+wasteBasisPoints/i],
  ['GST registration is explicit', /gstRegistered: boolean/i],
  ['line GST applicability is explicit', /gstApplicable/i],
  ['deposit inputs are explicit', /depositBasisPoints/i],
  ['incomplete costs are represented', /costStatus: "complete" \| "incomplete"/i],
  ['input SHA-256 hash is generated', /createHash\("sha256"\)/i],
  ['snapshots are frozen', /deepFreeze/i],
];

for (const [description, pattern] of engineChecks) {
  if (!pattern.test(engine)) throw new Error(`Stage 6 engine check failed: ${description}`);
}

if (/\.toFixed\s*\(/.test(engine) || /Math\.round\s*\(/.test(engine)) {
  throw new Error('Stage 6 engine must not use floating-point money rounding.');
}

const testChecks = [
  ['paving golden example exists', /paving cost-plus golden example/i],
  ['fixed sell behavior is tested', /fixed sell rates bill base quantity/i],
  ['half-up rounding is tested', /rounds fractional cents half-up/i],
  ['GST-free behavior is tested', /GST-free lines/i],
  ['unregistered GST behavior is tested', /not GST registered/i],
  ['deposit behavior is tested', /material deposit/i],
  ['incomplete cost behavior is tested', /cost and profit incomplete/i],
  ['negative margin behavior is tested', /negative gross profit/i],
  ['hash normalization is tested', /same input hash/i],
  ['determinism and immutability are tested', /does not mutate inputs and freezes snapshots/i],
  ['overflow is tested', /safe integer output/i],
];

for (const [description, pattern] of testChecks) {
  if (!pattern.test(tests)) throw new Error(`Stage 6 formula test check failed: ${description}`);
}

const databaseChecks = [
  ['snapshot table exists', /create table public\.pricing_calculation_snapshots/i],
  ['snapshot tenant foreign key exists', /business_id uuid not null references public\.businesses\(id\) on delete restrict/i],
  ['snapshot hash is constrained', /input_hash text not null check/i],
  ['snapshot totals reconcile', /total_cents_inc_gst = subtotal_cents_ex_gst \+ gst_cents/i],
  ['mutation trigger exists', /pricing_calculation_snapshots_immutable/i],
  ['RLS is forced', /force row level security/i],
  ['authenticated clients are read only', /grant select on table public\.pricing_calculation_snapshots to authenticated/i],
  ['trusted server can only select and insert', /grant select, insert on table public\.pricing_calculation_snapshots to service_role/i],
];

for (const [description, pattern] of databaseChecks) {
  if (!pattern.test(migration)) throw new Error(`Stage 6 snapshot migration check failed: ${description}`);
}

if (!/select plan\(19\);/i.test(databaseTest)) {
  throw new Error('Stage 6 snapshot pgTAP plan must contain nineteen checks.');
}

const settingsChecks = [
  ['business pricing settings table exists', /create table public\.business_pricing_settings/i],
  ['30 percent markup default is explicit', /default_markup_basis_points integer not null default 3000/i],
  ['deposit defaults to zero until configured', /material_deposit_basis_points integer not null default 0/i],
  ['settings use forced RLS', /business_pricing_settings force row level security/i],
  ['settings writes use manager RPC', /function public\.upsert_business_pricing_settings/i],
  ['settings writes are audited', /business_pricing_settings\.updated[\s\S]+business_pricing_settings/i],
];

for (const [description, pattern] of settingsChecks) {
  if (!pattern.test(settingsMigration)) throw new Error(`Stage 6 settings check failed: ${description}`);
}

if (!/select plan\(16\);/i.test(settingsTest)) {
  throw new Error('Stage 6 pricing settings pgTAP plan must contain sixteen checks.');
}

if (!/calculateQuote\(/.test(webhook) || !/formatAudCents/.test(webhook)) {
  throw new Error('Telegram quote path must use the deterministic pricing engine.');
}

if (/quantity \* rate\.rateExGst/.test(webhook) || /subtotalExGst \* 0\.1/.test(webhook)) {
  throw new Error('Telegram quote path still contains legacy floating-point pricing formulas.');
}

for (const phrase of ['AI does not calculate', 'integer hundred-thousandths', '30% markup', 'fixed-sell', 'SHA-256']) {
  if (!specification.includes(phrase)) throw new Error(`Stage 6 specification is missing: ${phrase}`);
}

console.log('Stage 6 deterministic pricing engine check passed.');
