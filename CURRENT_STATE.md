# CURRENT_STATE

Last verified: 2026-08-27

## CURRENT GATE

Gate 3 — Production security: PASS.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.
Gate 4 — Customer quote delivery: NOT STARTED.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Gate 3 security hardening PR #14: merged.
- Gate 3 merge SHA: `bec14aef064b9f75e02fa0ef2fd303cbdcd1f154`.
- PR #14 was merged with `[skip ci]` after its exact head candidate passed CI and clean database replay, so the database-only security merge did not trigger an unnecessary Netlify production deployment.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Live migration history: 35 entries.
- Source contains the exact live Gate 3 migration `20260827122411_gate3_revoke_public_pricing_settings_v3` with the same migration statement applied to production.
- QUICKQUOTE_V1_MASTER was formally amended on 2026-08-27 to defer Supabase leaked-password protection to the `Final Version ready for Pavers` milestone. It is no longer a Gate 3 blocker and does not block Gate 4.

## GATE 3 FINDINGS AND CHANGES

### SECURITY DEFINER grants

- Supabase Security Advisor identified `public.upsert_business_pricing_settings_v3(...)` as executable by `anon` because the function inherited `EXECUTE` from `PUBLIC`.
- Production migration `20260827122411_gate3_revoke_public_pricing_settings_v3` revoked PUBLIC/anon execute and explicitly retained only `authenticated` and `service_role` execute.
- Post-change live ACL verification: anon execute false; PUBLIC execute false; authenticated execute true; service_role execute true.
- Post-change Security Advisor no longer reports the anonymous SECURITY DEFINER warning.
- Other authenticated-callable SECURITY DEFINER functions were reviewed as intended application RPCs; targeted inspection confirmed hardened empty `search_path` configuration and application authentication and/or business-role checks.

### RLS

- All reviewed public application tables have RLS enabled.
- No public application table has direct anon DML privilege.
- RLS-enabled/no-policy findings for `private.api_rate_limit_buckets`, `public.quote_acceptance_tokens`, `public.xero_connections`, and `public.xero_oauth_states` were confirmed as intentional deny-by-default/service-only tables.
- No RLS weakening was performed.

### Storage

- All four QuickQuote storage buckets remain private: AI intake, job files, quote PDFs, and supplier imports.
- Storage object policies are granted to authenticated users only; no anon/public object policy was found.
- Tenant-aware path helper functions are SECURITY DEFINER with hardened empty `search_path` and authenticated user/business-role checks.
- Gate 3 regression tests prove own-business access and deny cross-business/other-user path substitution for the tested storage helpers.

### Audit visibility

- `public.business_audit_events` has RLS enabled and forced.
- Authenticated users have SELECT only; no authenticated write access.
- A rollback-only live test proved an owner can see their own business audit event and sees zero audit events from another business.

### Server-only secrets

- Netlify exposes only the browser-safe Supabase URL and publishable key through `VITE_` variables.
- `OPENAI_API_KEY` remains a Netlify secret consumed only by the server-side `extract-job` function.
- No Supabase service-role/secret key is configured in Netlify and no service-role key reference was found in repository application code.
- Resend and Xero production secrets are not configured yet; they belong to later release gates.

### Supabase Auth deferred item

- Security Advisor still reports leaked-password protection disabled.
- The Supabase organization is on the Free plan; the feature requires a supporting paid plan.
- By explicit product-owner decision, QUICKQUOTE_V1_MASTER now classifies this as `DEFERRED` to the `Final Version ready for Pavers` milestone.
- It must remain recorded as deferred until enabled and re-verified at that milestone.
- No plan upgrade or billing change was made.

## VERIFICATION

Final aligned Gate 3 PR head `c785439ce1ee6ef77e2e4764b081e6eac583fa17`:

- QuickQuote CI/CD run `33071783757`: PASS.
- `npm ci --no-audit --no-fund`: PASS.
- `npm test`: PASS.
- `npm run build`: PASS.
- Netlify function prebuild: PASS.
- Production deploy during PR verification: SKIPPED.
- Gate 1 Database Replay run `33071783705`: PASS.
- Fresh local Supabase startup: PASS.
- Full source-controlled migration replay: PASS.
- pgTAP database tests including Gate 3 security regressions: PASS.

No implementation, database, or deployment change was made when the leaked-password item was formally deferred; therefore the already-passed Gate 3 implementation tests were not rerun for the scope-only checkpoint change.

## SUPABASE PRODUCTION

- Project: `pijkrcctijgzyatysltt`.
- Project remains ACTIVE_HEALTHY based on the Gate 3 verification.
- Production data was not deleted or rewritten.
- One Gate 3 privilege-only migration was applied: `20260827122411_gate3_revoke_public_pricing_settings_v3`.
- Migration history is source-controlled and aligned at 35 entries.
- Material anonymous SECURITY DEFINER exposure found in Gate 3 is fixed.
- Leaked-password protection remains disabled and is formally deferred to `Final Version ready for Pavers`.

## NETLIFY PRODUCTION

- Site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Production application remains the Gate 2 verified deploy `6a900ea10243459227ff0f39` at application SHA `54dc13e44db5941d2334c1b96cd108feedc3c601`.
- Gate 3 merge and checkpoint changes use `[skip ci]`; no application redeploy is required for the database privilege/scope-only changes.

## GATE 3 STATUS

Gate 3: PASS.

Acceptance basis:
- RLS reviewed without weakening tenant isolation.
- SECURITY DEFINER grants reviewed and the material anonymous exposure fixed.
- Storage access and cross-tenant path behavior reviewed/tested.
- Server-only secrets reviewed.
- Security/performance advisors rerun after the production DDL.
- Owner-facing audit visibility verified.
- Gate 3 database change is source-controlled and replay-tested.
- Leaked-password protection is an explicitly documented deferred item in QUICKQUOTE_V1_MASTER and is not a current Gate 3 blocker.

No remaining Gate 3 blocker.

## NEXT EXACT ACTION

Gate 4 — Customer quote delivery. Inspect the existing quote-version, customer-safe web quote, PDF, email-delivery and secure-link workflow; confirm what is already implemented; then make only the smallest changes required to complete the intended V1 workflow. Do not start Gate 5 or later gates until Gate 4 passes.
