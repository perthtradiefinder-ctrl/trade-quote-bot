# CURRENT_STATE

Last verified: 2026-09-09 Australia/Perth

## CURRENT GATE

Gate 5 — Customer response.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.
Gate 3 — Production security: PASS at the last verified production baseline.
Gate 4 — Customer quote output: PASS.
Gate 5 — Customer response: IMPLEMENTED AND LIVE; PRODUCTION IPHONE UAT PENDING.

Do not begin Gate 6 until Gate 5 Accept / Decline / Question is implemented and production-proven against the exact immutable quote version.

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

## GATE 5 IMPLEMENTATION — AUTOMATED VERIFICATION PASS; PRODUCTION UAT PENDING

Implemented on the Gate 5 release branch:

saved immutable quote version
→ secure customer response path
→ Accept / Decline / Question
→ response recorded against the exact immutable quote version.

- secure, channel-neutral response links with 256-bit raw tokens retained only in browser URL fragments;
- SHA-256 token hashes stored in PostgreSQL, with expiry, revocation, view and consumption audit state;
- a customer-safe public quote bundle built only from the saved immutable quote version and pricing snapshot;
- Accept, Decline and Question responses permanently recorded against the exact quote version;
- Accept reuses the existing immutable `quote_acceptances` contract and freezes the accepted version;
- duplicate Accept taps and repeated submissions are idempotent;
- estimator response evidence is visible on the exact quote;
- browser clients cannot call service RPCs or read token hashes;
- customer submissions contain response intent and identity only, never financial values;
- Netlify rate limiting, hashed IP evidence, no-store/no-referrer headers and generic token errors.
- server-only compatibility with the existing masked Netlify `SUPABASE_SECTET_KEY` spelling, while preferring `SUPABASE_SECRET_KEY` when available; neither key is exposed to Vite/browser code.

Verification completed before production deployment:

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

The rolled-back live-database test was verified to leave no Gate 5 schema or fixture data behind. Pull-request CI and clean database replay subsequently passed. The additive Gate 5 schema and advisor-requested foreign-key indexes were applied to live Supabase as migrations `20260909161417_gate5_customer_response` and `20260909162027_gate5_customer_response_fk_indexes`. Post-migration security checks passed. PR #31 merged and the existing GitHub → Netlify pipeline deployed exact merge SHA `ca50c7db4149d7fe75f5a553f7e5206eb6bb61bf`; exact-SHA verification and production API smoke tests passed. Product-owner iPhone workflow remains pending. Gate 5 must not be marked PASS until the product owner confirms the manual production workflow.

## DEFERRED / OUT OF CURRENT GATE

- Xero until Gate 5 passes;
- supplier automation/live scraping;
- advanced measurement/photo measurement;
- white-label skins;
- unrelated UI polish or new infrastructure.

## SESSION HANDOVER

CURRENT GATE: Gate 5 — Customer response
STATUS: Gate 4 PASS; Gate 5 implementation, fresh replay, live database migration and production deployment PASS; iPhone UAT pending
COMPLETED: Gate 5 secure exact-version Accept / Decline / Question implementation; endpoint and contract tests; 43/43 rolled-back live Postgres assertions; full regression/build/function validation
TESTS: Full local and pull-request CI `npm test` PASS; clean Supabase database replay/pgTAP PASS; TypeScript/Vite build PASS; Netlify function bundle PASS; live Postgres rolled-back Gate 5 pgTAP 43/43 PASS with rollback verified
PRODUCTION STATE: Live Supabase has both Gate 5 migrations; Netlify deploy `6aa188f1785fb81878a30866` is READY and serves exact Gate 5 SHA `ca50c7db4149d7fe75f5a553f7e5206eb6bb61bf`; production API smoke tests PASS
BLOCKERS: Product-owner iPhone customer-response UAT remains required; Gate 5 is not yet PASS
NEXT EXACT ACTION: Product owner opens Q-0003 Version 5 through a newly prepared secure customer-response link on iPhone and confirms the exact version/customer-safe total renders before submitting any response.
