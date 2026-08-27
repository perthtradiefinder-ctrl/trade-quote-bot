# CURRENT_STATE

Last verified: 2026-08-27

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
- Current verified Gate 4 candidate head: `f53fd0fb5ecdd792eb40f2bbbf759a0a6da75ba3`.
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
- Delivery completion/failure uses existing service-only RPCs.
- Public customer route `/q/:token` reads through the service-only token RPC and returns an explicitly sanitized customer payload, not the raw internal quote bundle.
- Public PDF access uses a short-lived signed URL to the private PDF object.
- Customer Accept / Decline / Question remain disabled/not implemented because they belong to Gate 5.

## VERIFICATION

Final Gate 4 candidate `f53fd0fb5ecdd792eb40f2bbbf759a0a6da75ba3`:

- QuickQuote CI/CD run `33075979470`: PASS.
- `npm ci --no-audit --no-fund`: PASS.
- Full `npm test`: PASS.
- New Gate 4 deterministic PDF tests: PASS.
- New Gate 4 delivery safety verifier: PASS.
- Existing frontend safety verifier: PASS.
- `npm run build`: PASS.
- Netlify function prebuild including `send-quote` and `public-quote`: PASS.
- Production deployment in PR verification: SKIPPED as intended.
- Gate 1 Database Replay run `33075979624`: PASS.
- Fresh local Supabase startup, complete migration replay and pgTAP suite: PASS.

Initial PR candidate run `33075811685` had all tests pass but TypeScript build failed because the quote page had not narrowed the nullable business context before rendering delivery controls. That defect was corrected in the final candidate above; no workaround or type suppression was used.

## PRODUCTION CONFIGURATION REQUIRED BEFORE MERGE/DEPLOY

Netlify production currently has the existing browser-safe Supabase URL/publishable key and server-side OpenAI secret, but Gate 4 delivery cannot be production-proven until the following server-side configuration exists:

- `SUPABASE_SECRET_KEY` (preferred modern Supabase server secret; legacy `SUPABASE_SERVICE_ROLE_KEY` is supported only as a compatibility fallback). This must remain server-only and must never use a `VITE_` prefix.
- `RESEND_API_KEY` as a server-only secret.
- `QUOTE_EMAIL_FROM` using a sender/domain verified in Resend.
- `QUOTE_PUBLIC_BASE_URL` may be set explicitly to the production site URL; the function can otherwise use Netlify's production URL environment value.

Do not place any of these secret values in GitHub source, CURRENT_STATE, screenshots, or chat messages.

## SUPABASE PRODUCTION

- Project: `pijkrcctijgzyatysltt`.
- No Gate 4 production DDL has been applied.
- No production quote/email/token records were created during implementation verification.
- Existing private bucket and Stage 15/16 delivery contracts remain unchanged.

## NETLIFY PRODUCTION

- Site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Production remains the Gate 2 verified deploy `6a900ea10243459227ff0f39` at application SHA `54dc13e44db5941d2334c1b96cd108feedc3c601`.
- PR #15 has not changed production yet.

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

Remaining blockers:
- production server credentials/email sender are not configured;
- PR #15 is not yet merged/deployed;
- an actual production workflow has not yet proven `saved quote version → private immutable PDF → Resend email → delivery row sent → secure public web quote → signed PDF download`.

## NEXT EXACT ACTION

Configure the required server-only Supabase secret and Resend production sender/API key in Netlify without exposing the values. Then re-check PR #15, merge and deploy the exact verified candidate, and run one controlled real quote-delivery test that proves the immutable PDF, email-delivery record, secure customer link and PDF download all reference the exact saved quote version. Do not start Gate 5 until that production workflow passes.