# CURRENT_STATE

Last verified: 2026-09-09 Australia/Perth

## CURRENT GATE

Gate 2 — CI/CD production deployment: REGRESSION / BLOCKED.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: previously PASS, now blocked by Netlify deployment authentication regression.
Gate 3 — Production security: PASS at the last verified production baseline.
Gate 4 — Customer quote output: implementation merged to `main`, production deployment/UAT blocked by Gate 2 regression.
Gate 5 — Customer response: NOT STARTED.

Do not continue Gate 4 production UAT or begin Gate 5 until the Gate 2 deployment path is repaired and exact-SHA production parity is restored.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Default branch: `main`.
- Gate 4 implementation PR #28: MERGED.
- Gate 4 merge/application SHA: `e75a756dd380e06d1b893693ef5ea02e94a865e4`.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Live Supabase migration history remains aligned with the 35 source-controlled migrations.
- Netlify site: `quickquote-paving-hardscapes`.
- Netlify site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Last confirmed READY production deploy before the Gate 4 merge: `6a963385f44e5798df49d669`.
- Last confirmed production application SHA: `273cb01cd11034e19ffd5041e4b7383636af9cd3`.
- Production therefore does NOT yet contain the Gate 4 PDF/JPEG export implementation.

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

## GATE 4 IMPLEMENTATION MERGED

PR #28 — `Gate 4: downloadable PDF + JPEG quote export` — MERGED.

Verified branch code candidate SHA before merge:
`6eb7749afb2687d42a87bf2a81b5ea3bb01f9348`

Final PR head including CURRENT_STATE documentation:
`8b044a65378fd92d7ce3c9d124941aca5558e080`

Squash merge/application SHA:
`e75a756dd380e06d1b893693ef5ea02e94a865e4`

Implemented in `main`:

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

## VERIFIED PR TESTS

Final PR head `8b044a65378fd92d7ce3c9d124941aca5558e080`:

QuickQuote CI/CD run `34275918586` — PASS.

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
- customer PDF export tests: PASS.
- customer JPEG source-render tests: PASS.
- frontend verifier: PASS.
- `npm run build`: PASS.
- Netlify function validation: PASS.
- production deployment from PR: SKIPPED as intended.

Gate 1 Database Replay run `34275918475` — PASS.

- fresh local Supabase startup: PASS.
- complete source-controlled migration replay: PASS.
- pgTAP database suite: PASS.

## MAIN POST-MERGE VERIFICATION

Main application SHA `e75a756dd380e06d1b893693ef5ea02e94a865e4`:

QuickQuote CI/CD run `34276179070`:

- verify job: PASS;
- `npm ci`: PASS;
- full `npm test`: PASS;
- `npm run build`: PASS;
- Netlify function validation: PASS;
- verified artifact SHA check: PASS;
- production deploy job: FAIL.

Exact production deployment failure:

`JSONHTTPError: Forbidden`

The failure occurred at the Netlify CLI production deployment step after the workflow confirmed that `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID` were present. Production SHA verification and production API smoke tests were skipped because deployment did not complete.

This is an authentication/permission regression in the GitHub Actions → Netlify deployment path, not a Gate 4 application test failure.

## GATE 2 RECOVERY REQUIREMENT

Before any further production release work:

1. Repair/replace the GitHub Actions `NETLIFY_AUTH_TOKEN` with a Netlify personal access token that has permission to deploy to site `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
2. Keep the token only in GitHub Actions secrets; never put it in source, screenshots, documentation or chat.
3. Rerun the failed main QuickQuote CI/CD workflow after the secret is updated.
4. Require production deploy success.
5. Require `/build-sha.txt` to match the exact current `main` SHA.
6. Require the existing production API smoke tests to pass.
7. Record the new READY Netlify deploy ID and production SHA here.

Do not create a replacement Netlify site or replacement QuickQuote account to bypass this blocker.

## GATE 4 PASS CRITERIA REMAINING AFTER GATE 2 RECOVERY

Gate 4 is NOT YET PASS.

After exact-SHA production deployment is restored:

1. Run a signed-in iPhone workflow on a real saved quote version.
2. Confirm PDF downloads and opens correctly.
3. Confirm JPEG downloads and opens correctly.
4. Confirm the PDF/JPEG customer total exactly matches the saved immutable quote total.
5. Confirm internal cost/profit/margin/markup/internal SKU information is absent.
6. Confirm Share invokes the iPhone share sheet where supported, or cleanly falls back to download.
7. Confirm an existing persisted PDF is reused only when checksum/byte-size verification passes.

Do not begin Gate 5 until these Gate 4 checks pass.

## DEFERRED / OUT OF CURRENT GATE

- customer Accept / Decline / Question;
- Xero;
- supplier automation/live scraping;
- advanced measurement/photo measurement;
- white-label skins;
- unrelated UI polish or new infrastructure.

## SESSION HANDOVER

CURRENT GATE: Gate 2 — CI/CD deployment regression recovery
STATUS: BLOCKED by Netlify `Forbidden` on production deployment
COMPLETED: Gate 4 PDF/JPEG implementation merged to main; all application/build/database-replay tests pass
TESTS: PR final-head CI PASS; PR database replay PASS; main verify/build PASS; main production deploy FAIL only at Netlify auth
PRODUCTION STATE: Existing production remains READY on pre-Gate-4 SHA `273cb01cd11034e19ffd5041e4b7383636af9cd3`; Gate 4 code is not yet live
BLOCKERS: GitHub Actions `NETLIFY_AUTH_TOKEN` lacks valid current deployment permission
NEXT EXACT ACTION: Replace the GitHub Actions Netlify token with a valid token for the existing Netlify site, rerun the failed main workflow, and verify exact-SHA production deployment before resuming Gate 4 iPhone PDF/JPEG/share UAT.
