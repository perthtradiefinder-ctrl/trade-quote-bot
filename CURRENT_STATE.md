# CURRENT_STATE

Last verified: 2026-09-01

## CURRENT GATE

Gate 4 — Customer quote delivery: IN PROGRESS.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.
Gate 3 — Production security: PASS.
Gate 5 — Customer response: NOT STARTED.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Gate 4 implementation PR: #15 `Gate 4: customer quote delivery`.
- Gate 4 branch: `gate4/customer-quote-delivery-20260827`.
- Current verified Gate 4 candidate head: `13fc2d6848f86b0be23c3f39035a5634a1b5829f`.
- Gate 4 candidate is not merged or deployed yet.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Live migration history remains source-controlled and aligned at 35 entries; Gate 4 has required no database schema change so far.

## GATE 4 VERIFIED EXISTING FOUNDATION

- Immutable quote versions and pricing snapshots already exist.
- `quickquote-quote-pdfs` is a private Storage bucket.
- `quote_documents`, `quote_email_deliveries`, and `quote_acceptance_tokens` already exist in production.
- Existing RPCs already provide the required transactional contracts for immutable quote document bundles, PDF registration, delivery preparation/completion/failure, and tokenized public quote reads.
- Before Gate 4 implementation, live counts were: 4 quote versions, 0 quote documents, 0 email deliveries, and 0 acceptance tokens. This confirmed that database scaffolding existed but the intended customer-delivery workflow had not been completed.

## GATE 4 IMPLEMENTATION CANDIDATE

PR #15 adds the smallest release-critical delivery lane without starting Gate 5:

- Server-side deterministic PDF rendering from the exact saved immutable quote-version bundle.
- Customer PDF grouping fails closed if grouped customer-safe lines do not equal the immutable saved total.
- Generated PDF contains saved customer-visible scope/totals/assumptions/exclusions and does not consume internal cost/profit fields.
- Existing saved PDFs are checksum/byte-size verified before reuse.
- PDFs are stored only in the private `quickquote-quote-pdfs` bucket and registered against the immutable quote version.
- Authenticated estimator send flow uses the existing delivery-preparation RPC.
- Email transport is implemented through Resend with provider idempotency keyed to the saved delivery attempt.
- Secure raw customer tokens are server-secret-derived; only the token hash is stored in Supabase.
- Gate 4 functions now prefer `SUPABASE_SECRET_KEY`, accept the existing typo `SUPABASE_SECTET_KEY` as a temporary compatibility fallback, and retain `SUPABASE_SERVICE_ROLE_KEY` as the legacy fallback. This avoids exposing or regenerating the masked production secret while preserving the correct long-term variable name.
- Delivery completion/failure uses existing service-only RPCs.
- Public customer route `/q/:token` reads through the service-only token RPC and returns an explicitly sanitized customer payload, not the raw internal quote bundle.
- Public PDF access uses a short-lived signed URL to the private PDF object.
- Customer Accept / Decline / Question remain disabled/not implemented because they belong to Gate 5.

## VERIFICATION

Final Gate 4 candidate `13fc2d6848f86b0be23c3f39035a5634a1b5829f`:

- QuickQuote CI/CD run `33278614873`: PASS.
- `npm ci --no-audit --no-fund`: PASS via CI.
- Full `npm test`: PASS via CI.
- New Gate 4 deterministic PDF tests: PASS.
- New Gate 4 delivery safety verifier: PASS.
- Existing frontend safety verifier: PASS.
- `npm run build`: PASS.
- Netlify function prebuild including `send-quote` and `public-quote`: PASS.
- Production deployment in PR verification: SKIPPED as intended.
- Gate 1 Database Replay run `33278614829`: PASS.
- Fresh local Supabase startup, complete migration replay and pgTAP suite: PASS.

Initial PR candidate run `33075811685` had all tests pass but TypeScript build failed because the quote page had not narrowed the nullable business context before rendering delivery controls. That defect was corrected in the final candidate above; no workaround or type suppression was used.

### Production job-extraction/API hotfix — 31 August / 1 September 2026

A real authenticated iPhone test exposed a production defect in the existing `extract-job` AI intake path. The estimator transcript and three uploaded photos were present, but extraction did not return the confirmation workflow.

PR #16 first changed only the OpenAI request in `netlify/quickquote-functions/extract-job.mts`:

- The GPT-5.6 Luna structured extraction call now explicitly uses `reasoning: { effort: "none" }`, preserving the existing 900-token response budget for the required JSON output rather than the model's default reasoning allocation.
- No pricing formula, paving quantity formula, database schema, RLS policy, Storage rule or Gate 4 delivery behavior changed.
- PR #16 candidate SHA `47fb041626f5ccbc589fc9e2cc3a2ceffeccf38f`: QuickQuote CI/CD run `33404042628` PASS; Gate 1 Database Replay run `33404042658` PASS.
- PR #16 was squash-merged as application SHA `10fc846c1ea5164755728a233366a522382612aa`.
- Main QuickQuote CI/CD run `33404358873`: verify PASS; production deployment PASS; exact production SHA verification PASS.

Further live endpoint testing showed the production problem was broader than the OpenAI response budget:

- `/api/extract-job` was missing an explicit Netlify redirect and could fall through to the SPA/404 path.
- `/.netlify/functions/extract-job`, `/api/calculate-quote`, and `/.netlify/functions/calculate-quote` returned Netlify `502` with `error decoding lambda response`, proving the blocker was Netlify function response/runtime compatibility and not Supabase uploads or OpenAI credits.
- Main hotfix SHA `08b8efb3439e8d9d661fe62d74bf21009d5dd536` fixed the production API lane by adding the explicit `/api/extract-job` redirect, deploying function source with shared `lib` imports instead of the bad prebuilt function artifact, adding production API smoke tests, and returning Lambda-compatible JSON objects from both `calculate-quote` and `extract-job`.
- Intermediate CI/CD runs `33407871777` and `33408519451` correctly failed the new production API smoke test while production still returned `502`.
- QuickQuote CI/CD run `33409066081`: verify PASS; production deployment PASS; exact production SHA verification PASS; production API route smoke PASS.
- Production deploy `6a959f1bf44e573aaf49d741` was READY and stamped `QuickQuote 08b8efb3439e8d9d661fe62d74bf21009d5dd536`.
- Independent live checks confirmed production `/build-sha.txt` returned `08b8efb3439e8d9d661fe62d74bf21009d5dd536`, `/api/calculate-quote` returned expected `400` JSON for missing input, and `/api/extract-job` returned expected `401` JSON before authentication.

The required real authenticated iPhone retest then exposed the remaining runtime defect: the regular Lambda handler used `Netlify.env.get(...)` after authentication entered the function, producing `Netlify is not defined`.

PR #17 fixed only this runtime environment access and strengthened the production smoke test:

- `extract-job` now reads the existing Supabase URL, Supabase publishable key, and OpenAI key through Node `process.env`, which is supported by the deployed Netlify Lambda runtime.
- The production API smoke test now sends an invalid Bearer token with a valid-shaped business UUID and requires `403 Business access denied`. This forces the deployed function through environment lookup and Supabase auth verification without reaching OpenAI or consuming AI credits.
- PR #17 candidate SHA `ca6fb4134814b93261c0cdd79336e9ca0d74067e`: QuickQuote CI/CD run `33412570777` PASS; Gate 1 Database Replay run `33412570832` PASS.
- PR #17 was squash-merged as application SHA `da86aa4fe1fd89428e3e5d8a08c6d3810b7d9b42`.
- Main QuickQuote CI/CD run `33412791675`: verify PASS; `npm test` PASS; `npm run build` PASS; Netlify function validation PASS; production deployment PASS; exact production SHA verification PASS; enhanced production API runtime smoke PASS.
- Current Netlify production deploy `6a95a86d9dbf9a8c7a232e17` is READY at application SHA `da86aa4fe1fd89428e3e5d8a08c6d3810b7d9b42`.
- The deployed authenticated runtime path is now proven through Supabase rejection without OpenAI usage. One real valid-user iPhone retest is still required to prove the complete Supabase-authenticated OpenAI extraction response and confirmation workflow end to end.

## LIVE ACCOUNT/CREDIT CHECK

- Supabase project `pijkrcctijgzyatysltt`: `ACTIVE_HEALTHY`; publishable keys are enabled. No evidence of Supabase credit/resource exhaustion was found.
- Netlify project `quickquote-paving-hardscapes`: plan `nf_team_dev`; current production deploy `6a95a86d9dbf9a8c7a232e17` is READY. No evidence of Netlify credit/resource exhaustion was found.
- Resend account: API and logs are reachable. The configured sending domain `pocketquote.mooo.com` is still `not_started`, so the email blocker is DNS/domain verification, not proven credits.
- OpenAI Platform connector: API key target lookup is rejected by the connector, so the connected Platform billing/credit balance could not be verified from here. No `insufficient_quota`, rate-limit, or billing-quota API error has been observed in the QuickQuote production tests; the fixed production failures occurred before the successful extraction path could consume OpenAI tokens.

## PRODUCTION CONFIGURATION REQUIRED BEFORE MERGE/DEPLOY

Netlify production currently has the existing browser-safe Supabase URL/publishable key, server-side OpenAI secret, server-side Resend API key, a masked Supabase server secret under the misspelled key `SUPABASE_SECTET_KEY`, and `AWS_LAMBDA_JS_RUNTIME=nodejs22.x` configured through Netlify environment management. The latest deploy metadata still reports the functions as `nodejs24.x`, but the Lambda-compatible response and `process.env` hotfixes are production-proven on that runtime.

Gate 4 delivery cannot be production-proven until the following server-side configuration is fully verified:

- `SUPABASE_SECRET_KEY` (preferred modern Supabase server secret; legacy `SUPABASE_SERVICE_ROLE_KEY` and temporary typo fallback `SUPABASE_SECTET_KEY` are supported only for compatibility). This must remain server-only and must never use a `VITE_` prefix.
- `RESEND_API_KEY` as a server-only secret: present in Netlify production.
- `QUOTE_EMAIL_FROM` using a sender/domain verified in Resend: not configured because `pocketquote.mooo.com` remains pending/not started and required DNS records are absent.
- `QUOTE_PUBLIC_BASE_URL` may be set explicitly to the production site URL; the function can otherwise use Netlify's production URL environment value. An upsert was attempted for the production URL, but the variable did not appear in the follow-up Netlify environment listing, so it is not yet treated as verified.

Do not place any of these secret values in GitHub source, CURRENT_STATE, screenshots, or chat messages.

## SUPABASE PRODUCTION

- Project: `pijkrcctijgzyatysltt`.
- Current status: `ACTIVE_HEALTHY`.
- No Gate 4 production DDL has been applied.
- No production quote/email/token records were created during implementation verification.
- Existing private bucket and Stage 15/16 delivery contracts remain unchanged.

## NETLIFY PRODUCTION

- Site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Production deploy `6a95a86d9dbf9a8c7a232e17` is READY at application SHA `da86aa4fe1fd89428e3e5d8a08c6d3810b7d9b42`.
- `calculate-quote` and `extract-job` are deployed with fresh function digests and production API smoke coverage.
- The production smoke now exercises both the unauthenticated route and the authenticated-runtime environment/Supabase verification path for `extract-job` without consuming OpenAI credits.
- The deployment contains only production extraction/API hotfixes relative to the previously deployed application path; Gate 4 PR #15 remains unmerged and undeployed.

## GATE 4 STATUS

Gate 4 is NOT YET PASS.

Completed in the verified candidate:
- immutable saved-version PDF renderer;
- private PDF persistence/verification path;
- idempotent email transport implementation;
- expiring secure customer-link implementation;
- customer-safe public web quote implementation;
- estimator send UI;
- automated Gate 4 safety coverage.

Completed in production hotfix path:
- extraction and pricing API routes return valid production JSON responses instead of Netlify `502`;
- `/api/extract-job` is explicitly routed before the SPA fallback;
- the regular Netlify Lambda handler uses supported `process.env` access instead of the unavailable `Netlify` global;
- CI/CD now fails production deployment if either core API route is unhealthy or if the extraction runtime cannot reach Supabase auth verification.

Remaining blockers:
- one real valid-user iPhone retest of production `Extract job details` to prove Supabase-authenticated OpenAI extraction and the confirmation workflow end to end;
- production email sender is not configured because Resend domain verification is still pending/not started;
- `pocketquote.mooo.com` DNS records required by Resend are absent at the expected names: `resend._domainkey.pocketquote.mooo.com`, `rsend.pocketquote.mooo.com`, and `send.pocketquote.mooo.com`;
- PR #15 is not yet merged/deployed;
- an actual production workflow has not yet proven `saved quote version → private immutable PDF → Resend email → delivery row sent → secure public web quote → signed PDF download`.

## NEXT EXACT ACTION

Run one real valid-user iPhone retest of `Extract job details` against production deploy `6a95a86d9dbf9a8c7a232e17`. If extraction succeeds and shows the confirmation workflow, resume Gate 4 by publishing the required Resend DNS records for `pocketquote.mooo.com`, re-running Resend domain verification, setting `QUOTE_EMAIL_FROM`, then re-checking PR #15 before merge/deploy. If the authenticated retest fails, inspect the resulting concrete Supabase/OpenAI error before making any further code change. Do not start Gate 5 until Gate 4 passes.
