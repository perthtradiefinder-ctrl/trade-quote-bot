# CURRENT_STATE

Last verified: 2026-09-14 Australia/Perth

## CURRENT GATE

Gate 6 — Xero.

Gate 1 — Source-of-truth reconciliation: PASS at the last verified release baseline.
Gate 2 — CI/CD and production deployment: PASS.
Gate 3 — Production security: PASS at the last verified production baseline, with MakQuote presentation/security spot-checks passing after the 13 September migration.
Gate 4 — Customer quote output: PASS.
Gate 5 — Customer response: PASS.

Do not start Gate 7 until Xero OAuth, contact sync, accepted-quote sync, retry/idempotency and duplicate-prevention requirements are production-proven.

## AUTHORITATIVE SOURCE / PRODUCTION BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Default branch: `main`.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Netlify site: `quickquote-paving-hardscapes`.
- Netlify site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Product brand: MAKQUOTE; initial vertical: MakQuote Paving.
- Core financial rule remains unchanged: AI interprets/visualises; deterministic code and approved business data calculate commercial quantities and financial values.

## GATES 1–5

Gates 1–5 remain PASS from their previously production-proven checkpoints. This production release does not reopen or weaken those contracts.

Previously production-proven controls retained include:

- deterministic quantity and pricing engine;
- explicit zero removal/excavation semantics;
- business-controlled deterministic Price Book aliases;
- deterministic main-field / inset-border area split without double counting;
- customer-safe PDF/JPEG output and native share;
- immutable quote versions and pricing snapshots;
- exact-version Accept / Decline / Question customer responses;
- multi-business isolation and RLS;
- no customer exposure of internal cost, profit, margin, markup or private SKU data.

## MAKQUOTE V1 SCOPE AMENDMENT

The source-controlled MakQuote V1 amendment promotes the following into V1:

- MAKQUOTE / MakQuote Paving visible branding;
- paving-first V1 scope;
- protected Review / Quote Builder presentation controls;
- contractor-branded customer outputs;
- contractor-approved Paver Makeover visualisation;
- immutable quote-version branding, presentation and visual snapshots.

The following remain V1.1+ and are not required for this release:

- QuickMeasure / photo-derived commercial measurement;
- broader landscaping templates;
- advanced premium skin/theme system;
- subscription/billing tiers;
- custom customer domains;
- automatic supplier/live price feeds.


## PR #51 — MAKQUOTE REFERENCE LOGO LOCKUP UAT FIX

Follow-up Home/app logo UAT correction from supplied reference logos.

Problem observed in production after PR #50:

- the Home hero still used an oversized reconstructed code wordmark instead of the compact MakQuote reference lockup;
- the app shell had a second independent logo approximation, so MakQuote branding could render inconsistently across pages;
- the hero height and proportions still did not match the supplied compact premium artwork on iPhone Safari.

Resolution:

- added a single Safari-safe MakQuote reference lockup asset at `/assets/makquote-reference-lockup.svg`;
- added shared `MakQuoteLogoLockup` rendering for dashboard, app shell, and no-business state;
- Home dashboard now renders the compact reference lockup over the existing texture layer with `PAVING` centred beneath it;
- removed the oversized DOM wordmark from the Home hero while preserving the existing button grid, stats, recent quotes and navigation;
- deterministic pricing, quote versioning, customer response, Supabase/RLS and Xero flows are unchanged.

## PR #50 — MAKQUOTE HOME HERO SAFARI UAT FIX — MERGED

Follow-up Home dashboard UAT correction for iPhone Safari.

Problem observed in production after PR #49:

- the full-logo SVG wordmark rendered too dark/faded on iPhone Safari;
- the rebuilt asset still did not closely match the supplied premium MakQuote artwork;
- the Home hero looked like an image/card rather than a clean top-centred premium header.

Resolution:

- dashboard hero renders a Safari-safe DOM logo composition using the existing locked MQ mark plus real `MAKQUOTE` text;
- slogan remains centred as `MEASURE. VISUALISE. COST. QUOTE.`;
- `PAVING` remains centred beneath the slogan;
- no broken combined JPG, MQ-only SVG asset or full-wordmark SVG asset is rendered by the dashboard;
- existing Home buttons, stats, Recent Quotes and navigation remain unchanged;
- deterministic pricing, quote versioning, customer response, Supabase/RLS and Xero flows are unchanged.
## PR #40 — MAKQUOTE V1 FINISHING INTEGRATION — MERGED

PR #40 `MakQuote V1 finishing integration` was merged only after the guarded release-candidate head remained unchanged and its exact-head verification was green.

Verified release-candidate head before merge:

`49429fb5869bde24468826a13235b77063412f0d`

Main before merge:

`cf7f0576dca0bf8601e4e8e258a293c2b6533697`

Merge result:

`900e030c68f44d09b2860bd333b6ad1f1f14d251`

Implemented by the finishing integration:

- MakQuote application branding and navigation shell;
- Quote Builder customer-presentation controls with deterministic commercial values protected from direct editing;
- contractor branding settings and private logo storage;
- approved Paver Makeover persistence tied to the exact business/job;
- immutable `quote_version_presentations` and `quote_version_visuals` records;
- immutable branding snapshot on created quote versions;
- `api_create_quote_version_v3` quote creation path;
- customer web quote rendering from immutable presentation/branding data;
- secure server-only, token-validated access to snapshotted contractor logo, before-photo and concept-image assets;
- customer-safe visual specification limited to visual product/style information and containing no commercial quantities or financial values;
- PDF/JPEG presentation integration while preserving saved immutable totals;
- customer wording regression fixes including duplicate `bedding bedding` prevention and main-field/border colour presentation;
- Node and pgTAP regression/security coverage;
- existing Gate 6 Xero transport implementation carried forward, but not yet externally production-proven.

Important output limitation for UAT: the customer web quote can securely render the snapshotted contractor logo and approved Makeover images. Do not claim private image-pixel embedding in the deterministic PDF unless it is separately demonstrated in production UAT.

## MAIN CI/CD — EXACT MERGE SHA — PASS

GitHub Actions main push run:

- workflow: QuickQuote CI/CD;
- run #364 / run ID `34725892097`;
- exact head SHA: `900e030c68f44d09b2860bd333b6ad1f1f14d251`.

Verification job PASS:

- `npm ci`: PASS;
- full `npm test`: PASS;
- `npm run build`: PASS;
- Netlify function validation: PASS;
- verified commit stamping: PASS;
- production artifact packaging: PASS.

Production deploy job PASS:

- verified artifact SHA: PASS;
- production credentials check: PASS;
- exact verified artifact deploy: PASS;
- production `/build-sha.txt` exact GitHub SHA check: PASS;
- production API smoke tests: PASS.

Production Netlify deploy:

- production URL: `https://quickquote-paving-hardscapes.netlify.app`;
- deploy ID: `6aa5e2d6fa3838bb5377be0c`;
- deploy URL: `https://6aa5e2d6fa3838bb5377be0c--quickquote-paving-hardscapes.netlify.app`;
- verified production application SHA: `900e030c68f44d09b2860bd333b6ad1f1f14d251`.

Production smoke evidence:

- `/api/calculate-quote`: expected authenticated-input failure path PASS;
- `/api/extract-job`: unauthenticated rejection PASS;
- `/api/extract-job`: invalid-business-access rejection PASS;
- `/api/customer-response`: invalid/expired-token rejection PASS.

## LIVE SUPABASE — MAKQUOTE ADDITIVE MIGRATIONS APPLIED

The three source-controlled MakQuote migrations from merged SHA `900e030c68f44d09b2860bd333b6ad1f1f14d251` were applied to the existing live Supabase project in source order. No replacement project was created and no production data was deleted.

Source-controlled files:

1. `20260912233000_makquote_v1_branding_makeover_presentation.sql`
2. `20260913070000_makquote_v1_presentation_hardening.sql`
3. `20260913071000_makquote_v1_customer_brand_asset.sql`

Live Supabase migration records created by the production migration operation:

1. `20260912234206_makquote_v1_branding_makeover_presentation`
2. `20260912234240_makquote_v1_presentation_hardening`
3. `20260912234301_makquote_v1_customer_brand_asset`

The source file names and live migration versions are recorded separately here because the Supabase production migration action assigned execution-time versions. Names and applied SQL were taken from the exact merged Git SHA above.

Post-migration production security spot-check PASS:

- `job_makeovers`: RLS enabled and forced;
- `quote_version_presentations`: RLS enabled and forced;
- `quote_version_visuals`: RLS enabled and forced;
- authenticated estimator path can execute `api_approve_job_makeover`;
- authenticated/browser role cannot execute customer visual asset service resolver;
- authenticated/browser role cannot execute customer brand asset service resolver;
- service role can execute the visual and brand asset resolvers.

No pricing formula, quantity formula, approved rate, markup, margin, waste, GST, deposit or quote-total rule was changed by these migrations.

## FINAL PRODUCTION IPHONE UAT — IN PROGRESS

The merged code, live additive schema and exact-SHA Netlify deployment are in production UAT. The customer-output defects found during the real 13.41 m² quote test were patched in PR #41; remaining final iPhone UAT items still require pass/fail evidence before the finishing workflow is treated as fully production-proven.

Required final iPhone UAT coverage:

1. MAKQUOTE / MakQuote Paving branding and mobile navigation.
2. Light/dark application shell where available.
3. Real 13.41 m² paving quote regression:
   - removal = 0;
   - excavation = 0;
   - bedding = 40 mm;
   - edging = 4 m;
   - Brickies sand approved Price Book alias resolves;
   - Atlas Nuovo Pave 190×190×60 mm;
   - Charcoal main field = 9.59 m²;
   - Limestone one-course inset border = 3.82 m²;
   - confirmed border run = 20.1 m;
   - total paving remains 13.41 m²;
   - paver waste = 10%;
   - no laying pattern is invented if none has been contractor-confirmed.
4. Labour uses approved Price Book items and contractor-entered quantities/units only.
5. Review / Quote Builder Include/Edit/display controls work and deterministic quantities/rates/GST/totals remain protected from direct editing.
6. Contractor branding/logo/colour/tagline can be reviewed and the created quote snapshots the exact current branding.
7. Makeover uses a site photo and visual area, displays the confirmed paver/main colour/border configuration, requires explicit approval, and does not alter quote measurements or totals.
8. Created customer web quote renders the immutable contractor branding and included before/concept visuals with the concept disclaimer.
9. Customer output does not expose internal cost, profit, margin, markup or internal SKU data.
10. PDF/JPEG generation and device-native Share remain functional.
11. Accept / Question / Decline continue to bind to the exact immutable quote version.

Authoritative expected real-job commercial values for regression comparison:

- cost ex GST: `$1,182.53`;
- sell ex GST: `$1,537.28`;
- GST: `$153.73`;
- customer total: `$1,691.01`;
- gross profit ex GST: `$354.75`;
- gross margin: `23.08%`;
- default markup: `30%`.

Internal cost/profit/margin/markup values must not be exposed on the customer-facing quote.

## PR #41 — CUSTOMER QUOTED-WORKS + MAKQUOTE COPY UAT FIX — MERGED / DEPLOYED

PR #41 `UAT: customer-safe quoted works and MakQuote copy` was merged to `main` as:

`d1179b46fd96646334a032449590a0ff4ef726c5`

Implemented:

- customer `Quoted works` description now conditionally describes only the actual saved included work categories instead of always claiming base, bedding, compaction equipment and edge haunching;
- customer web preview and deterministic PDF grouping use the same customer-safe conditional description logic while preserving the immutable saved quote total;
- remaining visible `QuickQuote` wording in the affected quote workflow/settings was replaced with `MakQuote`;
- internal technical identifiers were deliberately left unchanged where not customer/user-visible to avoid unnecessary churn;
- regression coverage added for conditional quoted-work descriptions and the real Atlas Nuovo Pave UAT wording.

Pre-merge PR evidence:

- full `npm test`: PASS;
- `npm run build`: PASS;
- Netlify function validation: PASS;
- clean database replay / pgTAP: PASS.

Main production release evidence for SHA `d1179b46fd96646334a032449590a0ff4ef726c5`:

- verification job: PASS;
- exact verified artifact deployment: PASS;
- production `/build-sha.txt` exact-SHA verification: PASS;
- production API smoke tests: PASS on the successful retry.

The first production smoke attempt deployed the correct artifact and verified the exact SHA, but `/api/customer-response` returned a transient 502 for the deliberately invalid-token smoke request. Investigation confirmed the live rate-limit table/functions and customer-response SECURITY DEFINER functions existed and service-role execute grants were intact; no schema or security change was made. A single targeted deployment-job retry then passed all API smoke tests, including invalid/expired customer-response-token rejection.

Current Netlify deploy after the successful retry:

- deploy ID: `6aa6a056c2d4c68a4c354aaf`;
- state: `ready`;
- production serves exact application SHA `d1179b46fd96646334a032449590a0ff4ef726c5`.

No pricing formula, quantity formula, approved rate, markup, margin, waste, GST, deposit, quote immutability, RLS or Xero behavior was changed by PR #41.

## GATE 6 — XERO

Status: IMPLEMENTATION PRESENT, EXTERNAL PRODUCTION PROOF PENDING.

Required Gate 6 workflow remains:

Xero OAuth
→ contact sync
→ accepted quote sync
→ idempotent retry handling
→ no duplicate accounting records.

Gate 6 is not COMPLETE until this workflow is exercised against the intended Xero production/demo-company environment and the idempotency/duplicate-prevention evidence is verified. Do not start Gate 7 before that proof.

## DEFERRED / OUT OF V1

- QuickMeasure / advanced photo-derived commercial measurement;
- supplier automation/live scraping;
- advanced premium skin/theme system;
- subscription/billing tier machinery;
- custom customer domains;
- broader landscaping/concrete/fencing verticals;
- unrelated UI polish or replacement infrastructure.

## SESSION HANDOVER

CURRENT GATE: Gate 6 — Xero; final MakQuote production iPhone UAT remains the immediate release-validation task before completing external Xero proof
STATUS: PR #41 MERGED and deployed; conditional customer `Quoted works` wording fixed; affected visible QuickQuote copy replaced with MakQuote; exact merged SHA production-verified; final iPhone UAT still IN PROGRESS
COMPLETED: PR #41 merge to `d1179b46fd96646334a032449590a0ff4ef726c5`; conditional customer-safe quote grouping; MakQuote visible-copy correction in affected flow; regression tests; full CI/build/function validation; clean DB replay; exact-SHA production deploy; successful production API smoke retry
TESTS: full `npm test` PASS; `npm run build` PASS; Netlify function validation PASS; clean database replay/pgTAP PASS; production exact-SHA PASS; production API smoke suite PASS after one targeted retry; live Supabase customer-response function/grant spot-check PASS
PRODUCTION STATE: Netlify current deploy `6aa6a056c2d4c68a4c354aaf` is `ready` and serves exact application SHA `d1179b46fd96646334a032449590a0ff4ef726c5`; live Supabase schema/security remained unchanged by this UAT patch; no production data was deleted
BLOCKERS: remaining final MakQuote iPhone UAT items still need pass/fail evidence; Gate 6 Xero still requires real external OAuth/contact/accepted-quote/idempotency/duplicate-prevention proof
NEXT EXACT ACTION: on iPhone, reopen/recreate the real 13.41 m² customer quote and verify that `Quoted works` lists only actual included work and no visible QuickQuote branding remains in the customer-facing flow/PDF/JPEG. Record pass/fail; fix only launch-blocking UAT defects. Then complete the external Xero Gate 6 proof before Gate 7.
