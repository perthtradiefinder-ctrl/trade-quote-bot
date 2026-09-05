# CURRENT_STATE

Last verified: 2026-09-05 Australia/Perth

## CURRENT GATE

Gate 4 — Customer quote delivery: IN PROGRESS.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS for the last verified GitHub/Netlify production path; Netlify account usage is now pausing site traffic.
Gate 3 — Production security: PASS.
Gate 5 — Customer response: NOT STARTED.

Do not start Gate 5 until Gate 4 passes.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Production/main baseline SHA: `273cb01cd11034e19ffd5041e4b7383636af9cd3`.
- Targeted hosting migration branch: `migration/cloudflare-supabase-hosting-20260905`.
- Draft hosting migration PR: #27 `Migration: Cloudflare Pages + Supabase Edge Functions`.
- Verified migration implementation candidate before this checkpoint update: `a64c5aadc2d386764379e336e5a99fc122eb7ed6`.
- Gate 4 delivery PR #15 remains open and unmerged.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Live/source-controlled migration history remains aligned at 35 entries.

## HOSTING INCIDENT

The last Netlify production artifact is still recorded READY, but an authenticated iPhone browser check on 5 September showed Netlify's account-level page:

`Site not available — This site was paused as it reached its usage limits.`

This is a hosting/account-capacity blocker, not evidence of a QuickQuote application regression. No production data or production schema was changed in response.

## TARGETED NETLIFY → CLOUDFLARE/SUPABASE MIGRATION CANDIDATE

PR #27 is intentionally isolated and draft. It does not deploy or merge production.

Candidate architecture:

`Browser → Cloudflare Pages → same-origin /api/* Pages Functions → Supabase Edge Functions → existing Supabase/OpenAI services`

Implemented on the migration branch:

- Existing React/Vite application remains unchanged in its same-origin `/api/extract-job` and `/api/calculate-quote` browser contract.
- Added thin Cloudflare Pages Function proxies for `extract-job` and `calculate-quote`.
- Added Supabase Edge Function wrappers for `extract-job` and `calculate-quote`.
- Moved job extraction runtime logic into `lib/extract-job-core.ts` so Netlify and Supabase use the same deterministic intake safeguards.
- Preserved Supabase user authentication and active `business_members` membership verification inside the shared extraction path.
- Preserved the existing OpenAI structured interpretation contract; AI still cannot become financial authority.
- Reused the existing deterministic `pricing-v2` engine unchanged for quote calculations. A cross-runtime TypeScript normalization fix makes already-normalized `wasteBasisPoints`, `markupBasisPoints` and `gstApplicable` explicit in result objects; formulas and calculated values are unchanged.
- Added Cloudflare Pages SPA fallback and production-equivalent security/cache headers.
- Added dedicated hosting-migration CI and regression tests.
- No live Supabase Edge Function deployment, database DDL, RLS change, Storage change, production secret change or production hosting cutover has been performed.

## VERIFIED MIGRATION TEST EVIDENCE

Candidate `a64c5aadc2d386764379e336e5a99fc122eb7ed6` passed all required code-level checks before this checkpoint documentation commit:

- QuickQuote full `verify`: PASS.
- Hosting migration verification: PASS.
- Gate 1 fresh database replay: PASS.
- Production deployment from the PR: SKIPPED as intended.
- Migration-specific tests: 3/3 PASS.
  - Cloudflare proxy preserves route, authorization and body.
  - Supabase extraction core preserves the exact separate-scope case.
  - Inactive/missing business membership remains denied with 403.
- Intake regression suite: 25/25 PASS.
- Deterministic pricing regression suite: 22/22 PASS.
- Full QuickQuote test suite: PASS, including foundation, database stages 2–7, pricing, paving quantities, edging, intake, material matching, paver purchasing, customer scope, work requirements, quote domain and frontend safety verification.
- Existing quantity regression confirms excavation uses the separate confirmed excavation area.
- Customer Review scope regression preserves separate `38.42 / 18 / 25 m²` areas.
- `npm run build`: PASS.
- Cloudflare Pages artifact routing/header checks: PASS.
- Deno type-check of both Supabase Edge Functions: PASS.
- Fresh local Supabase startup, complete migration replay and pgTAP suite: PASS.

Exact retained regression:

- paving area: `38.42 m²`
- existing-paver removal: `18 m²`
- excavation area: `25 m²`
- excavation depth: `50 mm`
- deterministic excavation volume: `1.25 m³`

The migration candidate therefore preserves the current extraction and deterministic calculation contracts at code/CI level.

## RUNTIME PROOF STILL REQUIRED

The migration is NOT yet production-ready and PR #27 must remain draft.

There is currently no connected Cloudflare account/tool in this build session, so a real Cloudflare Pages preview cannot be created or inspected here. Creating a live production cutover without that preview would violate the release/change-control rules.

Required runtime proof before any production change:

1. Create/connect one non-production Cloudflare Pages project from PR #27.
2. Deploy the two Supabase Edge Functions in a non-production test environment with server-only secrets.
3. Confirm the Cloudflare same-origin `/api/extract-job` and `/api/calculate-quote` routes reach those functions.
4. On iPhone, sign in with the existing test user/business.
5. Run the exact `38.42 / 18 / 25 m² at 50 mm` extraction case.
6. Confirm estimator confirmation, quantity calculation and Review scope retain those values separately.
7. Run deterministic quote calculation and verify the browser result matches the existing pricing contract.
8. Only after that succeeds may a production-hosting cutover be considered.

Do not use the live Supabase production project as an experimental deployment target merely to prove hosting portability.

## GATE 4 DELIVERY STATE

Gate 4 is still NOT PASS.

PR #15 already contains the candidate customer-delivery lane:

- deterministic immutable saved-version PDF;
- private PDF persistence/checksum verification;
- idempotent email transport;
- expiring secure customer link;
- sanitized customer-safe web quote;
- estimator send controls.

Remaining delivery blockers include:

- PR #15 still needs reconciliation with current `main` before merge;
- Resend sending domain `pocketquote.mooo.com` is not verified for production sending;
- no production workflow has yet proven `saved quote version → immutable PDF → email → delivery record → secure web quote → signed PDF`;
- Accept / Decline / Question remain Gate 5 work and must not begin yet.

## PRODUCTION STATE

- GitHub `main` remains unchanged by PR #27.
- Live Supabase schema/data remain unchanged by PR #27.
- Netlify's last deployment artifact remains the last production host artifact, but account-level usage limits currently pause site access.
- Cloudflare is not production and has not been cut over.
- No accepted quote evidence has been changed.
- No secrets were added to source or this checkpoint.

## BLOCKERS

1. Non-production Cloudflare Pages runtime is not yet available/connected for real preview testing.
2. A non-production Supabase Edge runtime proof is still required before hosting cutover.
3. Netlify production site is account-level paused by usage limit.
4. Resend domain verification is unresolved.
5. Gate 4 PR #15 remains open and must be reconciled after hosting stability is proven.

## NEXT EXACT ACTION

Connect or create a free non-production Cloudflare Pages project for draft PR #27, deploy the two migration Supabase Edge Functions to a non-production environment, then run a signed-in iPhone proof of:

`login → 38.42/18/25 extraction → confirmation → deterministic quantities → deterministic quote calculation`

Do not merge PR #27, change DNS, replace production hosting, deploy migration functions to live production, or start Gate 5 until that runtime proof is green.

---

CURRENT GATE: Gate 4 — Customer quote delivery
STATUS: Hosting migration candidate built and code/CI-proven; live non-production runtime proof pending
COMPLETED: Isolated branch + draft PR #27; Cloudflare Pages proxy layer; Supabase Edge wrappers; shared extraction core; exact regression coverage; full test/build/database replay
TESTS: PASS at candidate `a64c5aadc2d386764379e336e5a99fc122eb7ed6`; production deploy skipped intentionally
PRODUCTION STATE: No migration production changes; Netlify traffic currently paused at account usage layer; Supabase production unchanged
BLOCKERS: Cloudflare preview/runtime connection; non-production Edge runtime proof; Resend domain; Gate 4 PR #15 reconciliation
NEXT EXACT ACTION: Create/connect the non-production Cloudflare/Supabase preview and run the signed-in iPhone extraction → deterministic quote proof before any production cutover
