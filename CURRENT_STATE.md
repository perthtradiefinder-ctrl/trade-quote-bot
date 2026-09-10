# CURRENT_STATE

Last verified: 2026-09-10 Australia/Perth

## CURRENT GATE

Gate 6 — Xero.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.
Gate 3 — Production security: PASS at the last verified production baseline.
Gate 4 — Customer quote output: PASS.
Gate 5 — Customer response: PASS.
Gate 6 — Xero: ISOLATED IMPLEMENTATION ON DRAFT PR #33; EXTERNAL XERO CONFIGURATION AND PRODUCTION UAT PENDING.

Do not start Gate 7 until Xero OAuth, contact sync, accepted-quote sync, retry/idempotency and duplicate-prevention requirements are production-proven.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Default branch: `main`.
- Gate 4 implementation PR #28: MERGED.
- Gate 4 merge/application SHA: `e75a756dd380e06d1b893693ef5ea02e94a865e4`.
- Gate 2 Netlify CLI update application SHA: `9b46de9b229e299432f95238238e5766a9dfd85f`.
- Gate 2 recovery/current-state SHA before this checkpoint: `0690f057b46529776d4aceb26342d6aef8f2148a`.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Live Supabase migration history includes the 35 baseline migrations plus Gate 5 migrations `20260909161417_gate5_customer_response` and `20260909162027_gate5_customer_response_fk_indexes`.
- Netlify site: `quickquote-paving-hardscapes`.
- Netlify site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Verified production deploy before this checkpoint commit: `6aa144df41665f265892ae83`.
- Verified production application SHA before this checkpoint commit: `0690f057b46529776d4aceb26342d6aef8f2148a`.
- GitHub `main` verified at the start of Gate 5: `59812693bb92aecc477e4d2268bb1891d3352c25`.
- Netlify production verified serving that exact SHA from ready deploy `6aa1536a2ed1b1e7cac0e2ea` before Gate 5 deployment.
- Gate 5 PR #31: MERGED.
- Gate 5 production application SHA: `ca50c7db4149d7fe75f5a553f7e5206eb6bb61bf`.
- Gate 5 production deploy: `6aa188f1785fb81878a30866` — READY.
- Gate 5 checkpoint SHA before final iPhone UAT: `6f81a5af1cae6b69f56f57db815783d3b992335c`.
- Gate 5 final checkpoint on `main`: `1cacb68278128686d8465b5dbfca0d0a963b2212`.
- Gate 6 isolated branch: `gate6/xero-minimal-20260910`.
- Gate 6 draft PR: #33.
- Gate 6 verified implementation SHA before this CURRENT_STATE update: `e3c4bdebf8c4fbe47b731160783e2a4b52a07a6f`.

## GATE 2 — PASS

The GitHub Actions `production` environment secret `NETLIFY_AUTH_TOKEN` was corrected with a valid token for the existing Netlify account/site. No replacement site or account was created.

Verified recovery and subsequent production runs confirm:

- `npm ci`: PASS;
- full `npm test`: PASS;
- `npm run build`: PASS;
- Netlify function validation: PASS;
- verified artifact SHA check: PASS;
- Netlify production deployment: PASS;
- `/build-sha.txt` exact GitHub SHA verification: PASS;
- production API smoke tests: PASS.

The previous `Unauthorized: could not retrieve project` / `Forbidden` authentication regression is resolved.

## APPROVED GATE 4 SCOPE AMENDMENT — 9 SEPTEMBER 2026

The product owner explicitly changed QuickQuote V1 customer delivery.

QuickQuote does not send customer quote emails itself.

Required Gate 4 workflow:

saved immutable quote version
→ customer-safe preview
→ immutable PDF
→ customer-safe JPEG
→ estimator download and/or device-native share.

The formal source-controlled amendment is:

`docs/QUICKQUOTE_V1_MASTER_AMENDMENT_20260909.md`

It supersedes only conflicting Gate 4 email/public-link requirements in QUICKQUOTE_V1_MASTER Version 1.0. All non-conflicting deterministic pricing, security, immutability, Xero, golden E2E and release-order rules remain in force.

Removed from Gate 4/V1 requirements:

- Resend production configuration;
- app-managed customer email transport;
- email idempotency as a required workflow;
- emailed secure customer quote links;
- `RESEND_API_KEY`, `QUOTE_EMAIL_FROM` and `QUOTE_PUBLIC_BASE_URL` as Gate 4 requirements.

Device-native sharing through the iPhone share sheet, including choosing Mail/Gmail, remains an approved Gate 4 output path.

## GATE 4 IMPLEMENTATION — PASS

Implemented and production-proven:

- deterministic customer-safe PDF rendering from the exact saved immutable quote-version bundle;
- customer grouping fails closed if grouped totals differ from the saved deterministic customer total;
- PDF contains customer-visible business/customer/job/scope/totals/GST/deposit/assumptions/exclusions/terms only;
- internal cost, gross profit, gross margin, markup and internal item/SKU detail are excluded;
- private PDF storage in `quickquote-quote-pdfs`;
- existing persisted PDF reuse only after checksum and byte-size verification;
- new PDF registration through the existing authenticated `api_register_quote_pdf` contract;
- customer-safe JPEG rendering from the exact saved immutable quote-version bundle;
- authenticated PDF and JPEG download controls in customer preview;
- device-native share of PDF/JPEG where supported;
- fallback to local file download when native sharing is unavailable;
- no Gate 5 Accept / Decline / Question behavior was added as part of Gate 4;
- no pricing-formula or quantity-formula change.

### Production iPhone UAT evidence — PASS

On 9 September 2026 the product owner completed signed-in iPhone production UAT and supplied evidence showing:

1. PDF save/download works and the file opens correctly.
2. JPEG save/download works and the image opens correctly.
3. Device-native Share works; Gmail delivery from the iPhone share flow succeeded.
4. Saved quote `Q-0003`, Version 5 renders customer total `$4,870.38`, subtotal ex GST `$4,427.62`, and GST `$442.76`.
5. The saved PDF includes immutable quote-version and pricing-snapshot identifiers.
6. Customer output contains no internal cost, gross profit, gross margin, markup or internal SKU detail.
7. Customer PDF export/reuse checksum and byte-size safeguards remain covered by the existing automated Gate 4 export tests.

Gate 4 is therefore PASS.

## GATE 5 — PASS

Implemented and production-proven:

saved immutable quote version
→ secure customer response path
→ Accept / Decline / Question
→ response permanently recorded against the exact immutable quote version.

- secure, channel-neutral response links with 256-bit raw tokens retained only in browser URL fragments;
- SHA-256 token hashes stored in PostgreSQL, with expiry, revocation, view and consumption audit state;
- a customer-safe public quote bundle built only from the saved immutable quote version and pricing snapshot;
- Accept, Decline and Question responses permanently recorded against the exact quote version;
- Accept reuses the existing immutable `quote_acceptances` contract and freezes the accepted version;
- duplicate Accept taps and repeated submissions are idempotent;
- estimator response evidence is visible on the exact quote;
- browser clients cannot call service RPCs or read token hashes;
- customer submissions contain response intent and identity only, never financial values;
- Netlify rate limiting, hashed IP evidence, no-store/no-referrer headers and generic token errors;
- server-only compatibility with the existing masked Netlify `SUPABASE_SECTET_KEY` spelling, while preferring `SUPABASE_SECRET_KEY` when available; neither key is exposed to Vite/browser code.

Automated verification completed before production deployment:

- targeted Gate 5 Node tests: PASS (5/5);
- Gate 5 static security contract: PASS;
- live Postgres rolled-back migration test: PASS (43/43 pgTAP assertions);
- exact quote-version binding: PASS;
- accepted-version immutability: PASS;
- duplicate Accept and response idempotency: PASS;
- expired and invalid token rejection: PASS;
- cross-business isolation and RLS: PASS;
- customer financial mutation rejection: PASS;
- response audit evidence: PASS;
- full repository `npm test`: PASS;
- TypeScript/Vite production build: PASS;
- Netlify function bundle validation: PASS.

The rolled-back live-database test was verified to leave no Gate 5 schema or fixture data behind. Pull-request CI and clean database replay subsequently passed. The additive Gate 5 schema and advisor-requested foreign-key indexes were applied to live Supabase as migrations `20260909161417_gate5_customer_response` and `20260909162027_gate5_customer_response_fk_indexes`. Post-migration security checks passed. PR #31 merged and the existing GitHub → Netlify pipeline deployed exact merge SHA `ca50c7db4149d7fe75f5a553f7e5206eb6bb61bf`; exact-SHA verification and production API smoke tests passed.

### Production iPhone customer-response UAT — PASS

On 10 September 2026 the product owner completed all three production customer-response paths on iPhone. Live Supabase records were independently checked after submission.

1. **Accept — PASS**
   - Quote `Q-0003`, Version 5.
   - Exact quote version ID: `2a6f6dee-cddf-4d10-906b-6c4ccc01e558`.
   - Customer-safe total shown before acceptance: `$4,870.38`.
   - Live response type: `accept`.
   - Live quote status after submission: `accepted`.
   - Acceptance recorded against Version 5 at `2026-09-09 18:07:53.037764+00`.

2. **Decline — PASS**
   - Quote `Q-0002`, Version 2.
   - Exact quote version ID: `6e95002a-2e78-41f1-9258-f8de8beefd90`.
   - Live response type: `decline`.
   - Live quote status after submission: `declined`.
   - Response recorded at `2026-09-09 18:51:48.284456+00`.

3. **Question — PASS**
   - Quote `Q-0001`, Version 1.
   - Exact quote version ID: `cac32e10-30b7-4cb3-8260-41e5abf32631`.
   - Live response type: `question`.
   - Question text persisted: `Can you confirm when the work can start?`.
   - Quote remained non-accepted/non-declined (`sent`), as intended.
   - Response recorded at `2026-09-09 18:53:43.109565+00`.

All three response paths rendered correctly on the target iPhone interface and persisted against the exact version shown to the customer. Gate 5 is therefore PASS.

## GATE 6 — XERO

Status: ISOLATED IMPLEMENTATION COMPLETE ON DRAFT PR #33; EXTERNAL XERO CONFIGURATION AND PRODUCTION UAT PENDING.

Implemented around the existing Stage 19 database contracts without replacing working schema:

Xero OAuth
→ organisation connection
→ accepted immutable quote candidate
→ deterministic contact lookup/create
→ deterministic DRAFT ACCREC invoice lookup/create
→ exact QuickQuote subtotal/GST/total reconciliation
→ sync completion/audit evidence.

Implementation details:

- standard Xero OAuth 2.0 authorization-code flow for a server web app;
- minimum required scopes: `offline_access`, `accounting.contacts`, `accounting.invoices`;
- callback returns a 302 redirect and does not render OAuth code/token material;
- Xero access and refresh tokens are encrypted with AES-256-GCM before existing database storage contracts are called;
- no Xero secret or token enters Vite/browser code;
- Settings UI exposes connect/reconnect and accepted-quote sync only to existing authorised business roles;
- only versions returned by the existing accepted-quote Xero candidate contract can be prepared for sync;
- contact identity is deterministic from the QuickQuote customer UUID;
- DRAFT invoice number is deterministic from QuickQuote quote number + immutable version number;
- Xero mutation requests use stored deterministic idempotency keys;
- retries first look up the deterministic remote contact/invoice, protecting against duplicate records even if an earlier Xero create succeeded but its HTTP response was lost;
- invoice completion fails closed unless Xero DRAFT subtotal, tax and total exactly equal the immutable QuickQuote pricing snapshot;
- pricing and quantity formulas were not changed;
- no live Xero rows, credentials or external accounting records were created during isolated implementation.

Automated verification on implementation SHA `e3c4bdebf8c4fbe47b731160783e2a4b52a07a6f`:

- full repository `npm test`: PASS;
- Gate 6 deterministic Xero mapping tests: PASS;
- AES-256-GCM token encryption/tamper test: PASS;
- simulated lost-contact-response retry with duplicate prevention: PASS;
- simulated lost-invoice-response retry with duplicate prevention: PASS;
- TypeScript/Vite production build: PASS;
- Netlify function bundle validation: PASS;
- production deployment job on pull-request CI: correctly SKIPPED;
- clean source-controlled Supabase database replay: PASS;
- pgTAP database tests after clean replay: PASS.

External production proof is still required before Gate 6 can pass. No prior Xero organisation/developer app credentials are recorded, and live Supabase Xero tables remain unconnected. Required server-only production configuration is:

- `XERO_CLIENT_ID`;
- `XERO_CLIENT_SECRET`;
- `XERO_REDIRECT_URI`;
- `XERO_TOKEN_ENCRYPTION_KEY` (base64 32-byte key).

The Xero application must use the existing QuickQuote production callback `/api/xero`. Configure and test with a Xero Demo Company first; do not merge/deploy the Gate 6 PR until external OAuth and accepted-quote sync can be safely proven.

## DEFERRED / OUT OF CURRENT GATE

- supplier automation/live scraping;
- advanced measurement/photo measurement;
- white-label skins;
- unrelated UI polish or new infrastructure.

## SESSION HANDOVER

CURRENT GATE: Gate 6 — Xero
STATUS: Gates 1–5 PASS; Gate 6 isolated implementation CI/replay PASS on draft PR #33; external Xero configuration and production UAT pending
COMPLETED: Xero authorization-code transport, encrypted token persistence path, organisation connection, deterministic contact sync, accepted immutable quote → DRAFT invoice sync, exact-total fail-closed check, retry/idempotency/duplicate-prevention logic, minimal Settings UI, automated retry tests
TESTS: PR #33 QuickQuote CI PASS (`npm test`, build, Netlify function bundle); Gate 1 clean database replay + pgTAP PASS; Gate 6 simulated lost-response retry tests PASS
PRODUCTION STATE: No Gate 6 code has been merged or deployed; live Supabase Xero connection/contact/invoice/sync tables were unchanged by this isolated build
BLOCKERS: Xero Developer OAuth app/demo-company configuration and server-only credentials are required before external OAuth/UAT; Gate 6 cannot be marked PASS yet
NEXT EXACT ACTION: Create or use a Xero Developer web app with the Demo Company, register the production callback `https://quickquote-paving-hardscapes.netlify.app/api/xero`, securely configure the four Xero Netlify variables, then run OAuth → connect organisation → sync accepted Q-0003 Version 5 → retry the same sync and prove one Xero contact + one DRAFT invoice only.
