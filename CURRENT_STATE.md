# CURRENT_STATE

Last verified: 2026-09-09 Australia/Perth

## CURRENT GATE

Gate 4 — Customer quote output: IN PROGRESS.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.
Gate 3 — Production security: PASS.
Gate 5 — Customer response: NOT STARTED.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Default branch: `main`.
- Current production/main baseline before Gate 4 merge: `273cb01cd11034e19ffd5041e4b7383636af9cd3`.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Netlify site: `quickquote-paving-hardscapes`.
- Netlify site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Current production deploy before Gate 4 merge: `6a963385f44e5798df49d669`, READY, titled `QuickQuote 273cb01cd11034e19ffd5041e4b7383636af9cd3`.
- Live Supabase migration history is aligned with the 35 source-controlled migrations.

## APPROVED GATE 4 SCOPE AMENDMENT — 9 SEPTEMBER 2026

The product owner explicitly changed QuickQuote V1 customer delivery.

QuickQuote will not send customer quote emails.

The required Gate 4 workflow is now:

saved immutable quote version
→ customer-safe preview
→ immutable PDF
→ customer-safe JPEG
→ estimator download and/or device-native share.

The formal source-controlled amendment is:

`docs/QUICKQUOTE_V1_MASTER_AMENDMENT_20260909.md`

It supersedes only conflicting Gate 4 email/public-link requirements in QUICKQUOTE_V1_MASTER Version 1.0. All non-conflicting deterministic pricing, security, immutability, Xero, golden E2E and release-order rules remain in force.

Removed from Gate 4/V1 requirements:

- Resend production configuration.
- customer email transport.
- email idempotency as a required workflow.
- emailed secure customer quote links.
- `RESEND_API_KEY`, `QUOTE_EMAIL_FROM` and `QUOTE_PUBLIC_BASE_URL` as Gate 4 requirements.

Existing database structures created for earlier email/public-link designs are not being destructively removed.

## GATE 4 IMPLEMENTATION CANDIDATE

PR #28 — `Gate 4: downloadable PDF + JPEG quote export`

Branch:
`gate4/pdf-jpeg-download-20260909`

Verified code candidate SHA:
`6eb7749afb2687d42a87bf2a81b5ea3bb01f9348`

Implemented:

- deterministic customer-safe PDF rendering from the exact saved immutable quote-version bundle;
- customer grouping fails closed if grouped totals differ from the saved deterministic customer total;
- PDF contains customer-visible business/customer/job/scope/totals/GST/deposit/assumptions/exclusions/terms only;
- internal cost, gross profit, gross margin, markup and internal item/SKU detail are excluded;
- private PDF storage in `quickquote-quote-pdfs`;
- existing persisted PDF reuse only after checksum and byte-size verification;
- new PDF registration through the existing authenticated `api_register_quote_pdf` contract;
- customer-safe JPEG rendering from the exact saved immutable quote-version bundle;
- browser JPEG conversion through SVG → Canvas → JPEG;
- authenticated PDF and JPEG download controls in customer preview;
- device-native share of PDF + JPEG where supported;
- fallback to local file download when native sharing is unavailable;
- explicit UI statement that QuickQuote does not send customer email;
- no Gate 5 Accept / Decline / Question implementation;
- no database schema, RLS, storage-policy, pricing-formula or quantity-formula change.

## VERIFICATION

Verified code candidate `6eb7749afb2687d42a87bf2a81b5ea3bb01f9348`:

QuickQuote CI/CD run `34275606110` — PASS.

- `npm ci --no-audit --no-fund`: PASS.
- full `npm test`: PASS.
- pricing tests: PASS.
- paving quantity tests: PASS.
- edging tests: PASS.
- intake/separate-scope tests: PASS.
- material matching tests: PASS.
- paver purchasing tests: PASS.
- customer-scope tests: PASS.
- work-requirement tests: PASS.
- quote-domain tests: PASS.
- new customer PDF export tests: PASS.
- new customer JPEG source-render tests: PASS.
- frontend verifier: PASS.
- `npm run build`: PASS.
- Netlify function validation: PASS.
- production deployment from PR: SKIPPED as intended.

Gate 1 Database Replay run `34275606126` — PASS.

- fresh local Supabase startup: PASS.
- complete source-controlled migration replay: PASS.
- pgTAP database suite: PASS.

Two implementation-only CI failures occurred before the verified candidate:

1. TypeScript rejected explicit `.ts` imports and browser `Uint8Array<ArrayBufferLike>` values at Web API boundaries.
2. Removing `.ts` imports fixed Vite but broke Node 24 native TypeScript test resolution.

The verified candidate resolves both without weakening tests: explicit TypeScript imports are allowed under the existing no-emit Bundler configuration, and browser crypto/File boundaries receive explicit `ArrayBuffer` copies.

## PRODUCTION STATE

Production remains on the previously verified main SHA until PR #28 is deliberately merged.

No Supabase DDL or production data migration is required for this Gate 4 change.

No customer email system is required for Gate 4.

## GATE 4 PASS CRITERIA REMAINING

Gate 4 is NOT YET PASS.

Before Gate 4 can pass:

1. Merge PR #28 only after its final head remains green.
2. Confirm main CI/CD deploys the exact merged SHA to the existing Netlify production site.
3. Run a signed-in iPhone workflow on a real saved quote version.
4. Confirm PDF downloads and opens correctly.
5. Confirm JPEG downloads and opens correctly.
6. Confirm the PDF/JPEG customer total exactly matches the saved immutable quote total.
7. Confirm internal cost/profit/margin/markup/internal SKU information is absent.
8. Confirm Share invokes the iPhone share sheet where supported, or cleanly falls back to download.
9. Confirm an existing persisted PDF is reused only when checksum/byte-size verification passes.

Do not begin Gate 5 until these Gate 4 checks pass.

## DEFERRED / OUT OF CURRENT GATE

- customer Accept / Decline / Question;
- Xero;
- supplier automation/live scraping;
- advanced measurement/photo measurement;
- white-label skins;
- unrelated UI polish or new infrastructure.

## SESSION HANDOVER

CURRENT GATE: Gate 4 — Customer quote output
STATUS: Implementation candidate verified; merge/deploy and iPhone export UAT still required
COMPLETED: Approved scope amendment; PDF renderer; JPEG renderer; download/share UI; safety regression coverage; clean database replay
TESTS: CI/CD PASS at code SHA `6eb7749afb2687d42a87bf2a81b5ea3bb01f9348`; Gate 1 replay PASS
PRODUCTION STATE: Existing production unchanged at `273cb01cd11034e19ffd5041e4b7383636af9cd3` / deploy `6a963385f44e5798df49d669`
BLOCKERS: Final PR head verification, production deploy, signed-in iPhone PDF/JPEG/share UAT
NEXT EXACT ACTION: Verify the final PR #28 head, merge only if green, confirm exact-SHA Netlify production deployment, then run the signed-in iPhone PDF/JPEG/share workflow. Do not start Gate 5.
