# CURRENT_STATE

Last verified: 2026-09-11 Australia/Perth

## CURRENT GATE

Gate 6 — Xero.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.
Gate 3 — Production security: PASS at the last verified production baseline.
Gate 4 — Customer quote output: PASS.
Gate 5 — Customer response: PASS.

Gate 6 may now begin. Do not start Gate 7 until Xero OAuth, contact sync, accepted-quote sync, retry/idempotency and duplicate-prevention requirements are production-proven.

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
- Materials UAT regression PR #34: MERGED.
- Materials UAT code-bearing merge SHA: `2cf669153948cfab068fb3f4761ff779134d76c8`.
- Explicit-zero scope UAT regression PR #35: MERGED.
- Explicit-zero scope code-bearing merge SHA: `e431b0f267420e6cfe9c746afdbef61cac24cd82`.
- Bedding material UAT regression PR #36: MERGED.
- Bedding material code-bearing merge SHA: `c98c4640c18a9881ccd828b7b239535f36e2a93c`.
- Price-book matching aliases PR #37: MERGED.
- Price-book matching aliases merge SHA: `23c310800e179985cfbc8f922aa2926d08ef9493`.
- Live alias migration: `20260911175500_price_book_match_aliases` / Supabase migration `price_book_match_aliases`.
- Current verified Netlify production build SHA: `23c310800e179985cfbc8f922aa2926d08ef9493`.
- Main workflow run #349 verified exact-SHA production deployment and production API smoke tests.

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

## PRODUCTION UAT REGRESSION FIX — MATERIALS — 11 SEPTEMBER 2026

A real iPhone quote test identified that Step 3 could remain blocked after the estimator deliberately corrected an automatic approved-material suggestion. The UI stated that the automatic suggestion could be changed, but readiness validation still required the chosen item to equal the suggestion.

PR #34 fixed this without changing any pricing or quantity formula:

- automatic approved-material matching remains advisory;
- a deliberate compatible approved price-book selection by the estimator is accepted for Step 3 readiness;
- the original inferred/requested target is retained separately from the generic material slot;
- named `... Pave` ranges such as `Nuovo Pave` are recovered before the generic `Pave` token, preventing the Easi/Nuovo tie observed in UAT;
- regression coverage proves the real `Nuovo Pave` wording selects the approved Nuovo item and preserves the estimator override path.

Verification:

- PR #34 QuickQuote CI/CD: PASS;
- PR #34 clean database replay: PASS;
- code-bearing merge SHA: `2cf669153948cfab068fb3f4761ff779134d76c8`;
- main push full `npm test`: PASS;
- main push `npm run build`: PASS;
- Netlify function validation: PASS;
- exact verified artifact deployment: PASS;
- production `/build-sha.txt` exact-SHA check: PASS;
- production API smoke tests: PASS.

The separate real-job UAT gap remains: a mixed Charcoal field / Limestone one-course border is still represented as one total paver material quantity. No AI-derived financial or material split has been introduced; this remains an explicit follow-up defect.

## PRODUCTION UAT REGRESSION FIX — EXPLICIT ZERO SCOPE — 11 SEPTEMBER 2026

The same real iPhone quote test identified a second deterministic input defect: entering `0` for `Existing paver removal m²` was rejected as non-positive, while entering `0` for `Excavation area m²` was rejected by the quantity engine or could fall back to the full paving area in customer scope generation.

PR #35 fixed the complete zero-scope path without changing pricing formulas:

- explicit `0` removal area is accepted as contractor-confirmed no removal;
- explicit `0` excavation area is accepted as contractor-confirmed no excavation area;
- blank retains the existing meaning of full paving area where applicable;
- the deterministic paving quantity engine preserves an explicit zero excavation area instead of replacing it with full area;
- customer-scope generation preserves explicit zero and does not add removal/excavation work for that zero scope;
- Step 2 help text now states `Enter 0 for none` and reserves blank for full-area scope;
- regression tests cover the real 13.41 m² job with 0 removal, 0 excavation, 40 mm bedding and 4 m edging.

Verification:

- PR #35 full `npm test`: PASS;
- PR #35 `npm run build`: PASS;
- PR #35 Netlify function validation: PASS;
- PR #35 clean database replay / pgTAP: PASS;
- merge SHA: `e431b0f267420e6cfe9c746afdbef61cac24cd82`;
- main push full `npm test`: PASS;
- main push `npm run build`: PASS;
- main push Netlify function validation: PASS;
- exact verified production artifact deployment: PASS;
- production `/build-sha.txt` serves exact SHA `e431b0f267420e6cfe9c746afdbef61cac24cd82`;
- production API smoke tests: PASS;
- Netlify deploy: `6aa3c3e58a7e0fbc909f191e`.

No schema, RLS, price-book rate, markup, GST, waste, or quote-immutability contract was changed.

### Production iPhone retest — PASS

On 11 September 2026 the product owner retested the real 13.41 m² quote on the live iPhone production interface and supplied screenshots proving:

- `Existing paver removal m² = 0` is accepted with no validation error;
- `Excavation area m² = 0` is accepted and remains explicit zero;
- calculated excavation is `0 m³ · 0 m² at 0 mm`;
- base material is `0 t`;
- bedding material is `0.59 m³` from the saved 1.1x bedding order factor;
- edging remains `4 m`;
- the estimator can confirm the site quantities and the `Materials` button becomes enabled.

The explicit-zero production regression is therefore CLOSED.

## PRODUCTION UAT REGRESSION FIX — BEDDING MATERIAL MATCH — 11 SEPTEMBER 2026

The same production iPhone quote then showed that `Brickies sand 40mm for whole job` reached Step 3 as generic `Bedding material`, so no approved bedding item was automatically selected even though the live price book contained one unambiguous item explicitly for paving bedding.

PR #36 attempted a narrow fallback by selecting the sole approved item named for paving bedding. The product owner then chose a more general business-controlled alias design instead of accumulating hard-coded matching rules. PR #37 supersedes that temporary matching path.

## PRODUCTION UAT REGRESSION FIX — PRICE-BOOK MATCHING ALIASES — 11 SEPTEMBER 2026

PR #37 implements business-controlled deterministic aliases for approved materials:

- `price_book_items.match_aliases text[]` stores owner/admin-approved related words;
- the Price Book editor exposes a `Related words / aliases` field;
- aliases identify an approved material only and never provide a price, quantity, GST value, markup, waste, margin or quote total;
- intake compares the estimator's original wording against approved aliases deterministically;
- one unique material match in a slot is written back as the exact approved item name for downstream matching;
- zero matches remain manual;
- multiple same-slot matches fail closed and require estimator confirmation;
- the temporary generic bedding fallback from PR #36 was removed;
- the existing versioned price-book write remains authoritative for all financial values;
- alias edits are audit logged and do not modify historical quote snapshots or accepted quotes.

Initial live aliases were seeded for:

- `Brickies sand for paving bedding`: `brick sand`, `brickie sand`, `brickies sand`, `bedding sand`, `paving sand`, `sand bedding`;
- `Crackerdust`: `cracker dust`, `crackerdust`, `crusher dust`, `blue metal dust`;
- `Atlas Nuovo Pave 190x190x60mm`: `nuovo`, `nuovo pave`, `nuovo paver`, `atlas nuovo`.

Verification:

- PR #37 full `npm test`: PASS after one compile-only call-site omission was corrected;
- PR #37 `npm run build`: PASS;
- PR #37 Netlify function validation: PASS;
- PR #37 clean database replay / pgTAP: PASS;
- live Supabase migration applied successfully;
- live alias seed values verified;
- new alias write RPC is not executable by `anon` and is executable by `authenticated`;
- merge SHA: `23c310800e179985cfbc8f922aa2926d08ef9493`;
- main workflow run #349 full tests/build/function validation: PASS;
- exact verified production deployment: PASS;
- production `/build-sha.txt` serves exact merge SHA;
- production API smoke tests: PASS.

Production iPhone retest of the alias-based match is still required before closing this regression.

## GATE 6 — XERO

Status: NOT YET STARTED IN THIS CHECKPOINT.

Required Gate 6 workflow remains:

Xero OAuth
→ contact sync
→ accepted quote sync
→ idempotent retry handling
→ no duplicate accounting records.

Existing source/live schema may contain Xero scaffolding, but Gate 6 must not be marked complete until the intended external Xero workflow is implemented and production-proven.

## DEFERRED / OUT OF CURRENT GATE

- supplier automation/live scraping;
- advanced measurement/photo measurement;
- white-label skins;
- unrelated UI polish or new infrastructure.

## SESSION HANDOVER

CURRENT GATE: Gate 6 — Xero; real-job production UAT regression validation is being completed before resuming Gate 6 work
STATUS: Gates 1–5 PASS; explicit-zero scope regression is CLOSED; business-controlled material alias matching is merged, migrated and exact-SHA production-deployed, awaiting iPhone retest
COMPLETED: PR #34 fixed Step 3 approved-material override/Nuovo matching; PR #35 fixed explicit `0` removal/excavation semantics end-to-end; PR #37 replaced the temporary bedding fallback with deterministic owner/admin-controlled Price Book aliases and seeded Brickies sand, Crackerdust and Nuovo aliases
TESTS: PR #37 full `npm test` PASS; clean database replay/pgTAP PASS; build/function validation PASS; main workflow #349 full test/build/function validation PASS; exact production SHA verification PASS; production API smoke tests PASS; live alias data and RPC permissions verified
PRODUCTION STATE: Netlify production serves exact application SHA `23c310800e179985cfbc8f922aa2926d08ef9493`; live Supabase contains `match_aliases` plus the audited `upsert_price_book_item_v2` RPC; no pricing formula, quantity formula, approved rate, GST, waste or quote-immutability rule changed
BLOCKERS: Production iPhone must prove `Brickies sand` now resolves through the Price Book alias and that `Labour & equipment` becomes enabled; mixed Charcoal/Limestone paver quantity split remains unresolved and must not be replaced by guessed quantities; Gate 6 Xero is still not production-proven
NEXT EXACT ACTION: Refresh the live QuickQuote app on iPhone and start/re-extract the real quote so the new alias resolver sees the original wording; confirm `Brickies sand for paving bedding` auto-selects with the approved rate and `Labour & equipment` becomes enabled. Then address the deterministic mixed Charcoal/Limestone border quantity split before resuming Gate 6 Xero.
