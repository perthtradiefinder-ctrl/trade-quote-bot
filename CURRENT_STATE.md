# CURRENT_STATE

Last verified: 2026-08-27

## CURRENT GATE

Gate 3 — Production security: IN PROGRESS / BLOCKED.

Gate 1 — Source-of-truth reconciliation: PASS.
Gate 2 — CI/CD and production deployment: PASS.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Gate 3 security hardening PR #14: merged.
- Gate 3 merge SHA: `bec14aef064b9f75e02fa0ef2fd303cbdcd1f154`.
- PR #14 was merged with `[skip ci]` after its exact head candidate passed CI and clean database replay, so the database-only security merge did not trigger an unnecessary Netlify production deployment.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Live migration history: 35 entries.
- Source now contains the exact live Gate 3 migration version/name `20260827122411_gate3_revoke_public_pricing_settings_v3` with the same migration statement text applied to production.
- Previously verified Gate 1 migration history remains intact; Gate 3 adds one tested, source-controlled privilege-hardening migration.

## GATE 3 FINDINGS AND CHANGES

### SECURITY DEFINER grants

- Supabase Security Advisor identified `public.upsert_business_pricing_settings_v3(...)` as executable by `anon` because the function inherited `EXECUTE` from `PUBLIC`.
- The function body already required `auth.uid()` and `private.can_manage_business(...)`, but PUBLIC/anon RPC exposure was unnecessary and violated least privilege.
- Production migration `20260827122411_gate3_revoke_public_pricing_settings_v3` revoked PUBLIC/anon execute and explicitly retained only `authenticated` and `service_role` execute.
- Post-change live ACL verification: anon execute false; PUBLIC execute false; authenticated execute true; service_role execute true.
- Post-change Security Advisor no longer reports the anonymous SECURITY DEFINER warning.
- Other advisor warnings for authenticated-callable SECURITY DEFINER functions were reviewed as intended application RPCs. Targeted live inspection confirmed application SECURITY DEFINER functions use hardened empty `search_path` configuration, and authenticated-callable functions contain application authentication and/or business-role checks.

### RLS

- All public application tables reviewed have RLS enabled.
- No public application table has direct anon DML privilege.
- The advisor's RLS-enabled/no-policy findings were reviewed for `private.api_rate_limit_buckets`, `public.quote_acceptance_tokens`, `public.xero_connections`, and `public.xero_oauth_states`.
- These are intentional deny-by-default/service-only tables: RLS is enabled and forced, no policies exist, and neither anon nor authenticated has direct DML access.
- No RLS weakening was performed.

### Storage

- All four QuickQuote storage buckets remain private: AI intake, job files, quote PDFs, and supplier imports.
- Storage object policies are granted to authenticated users only; no anon/public object policy was found.
- Tenant-aware path helper functions are SECURITY DEFINER with hardened empty `search_path` and require authenticated user/business-role checks.
- Gate 3 regression tests prove AI-intake and supplier-import helpers allow an authenticated member's own business/user path and deny cross-business and other-user path substitution.

### Audit visibility

- `public.business_audit_events` has RLS enabled and forced.
- Authenticated users have SELECT only; no authenticated write access.
- The SELECT policy uses active business membership.
- A rollback-only live test proved an owner can see their own business audit event and sees zero audit events from another business.

### Server-only secrets

- Netlify production configuration exposes only the browser-safe Supabase URL and publishable key through `VITE_` variables.
- `OPENAI_API_KEY` is stored as a Netlify secret and is consumed only in the server-side `extract-job` function.
- No Supabase service-role/secret key is configured in Netlify and no service-role key reference was found in the repository application code.
- Resend and Xero production secrets are not configured yet; they belong to later release gates.

### Supabase Auth

- Security Advisor reports leaked-password protection disabled.
- The Supabase organization is currently on the Free plan.
- Supabase documentation states leaked-password protection is available on Pro plan and above.
- No plan upgrade or billing change was made during Gate 3.
- This remains the blocking Gate 3 requirement from the V1 master specification.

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
- pgTAP database tests including new Gate 3 security regressions: PASS.

Initial Gate 3 head `69d8f8a882b1732475861ff82386790283984de1` also passed CI run `33071495370` and clean database replay `33071495338` before the production migration was applied. The branch was then renamed to the exact live migration version and reverified as above.

Post-production-DDL checks:

- Supabase project remains ACTIVE_HEALTHY.
- Live migration history is 35 entries.
- Anonymous/Public execute on pricing settings v3 is removed.
- Security Advisor rerun completed after DDL.
- Performance Advisor rerun completed after DDL; it reports a pre-existing RLS init-plan performance warning on `material_purchase_rules` plus unused-index informational findings. These are not security regressions from the Gate 3 change and were not modified in this gate.

## SUPABASE PRODUCTION

- Project: `pijkrcctijgzyatysltt`.
- Production data was not deleted or rewritten.
- One privilege-only migration was applied: `20260827122411_gate3_revoke_public_pricing_settings_v3`.
- Migration history is source-controlled and aligned at 35 entries.
- Material anonymous SECURITY DEFINER exposure found in Gate 3 has been fixed.
- Leaked-password protection remains disabled because the current organization plan is Free.

## NETLIFY PRODUCTION

- Site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Production application remains the Gate 2 verified deploy `6a900ea10243459227ff0f39` at application SHA `54dc13e44db5941d2334c1b96cd108feedc3c601`.
- Gate 3 source merge used `[skip ci]`; no application redeploy was required for the database privilege-only change.

## GATE 3 STATUS

Gate 3 is NOT YET PASS.

Completed:
- RLS review.
- SECURITY DEFINER grant review and material anon exposure fix.
- Storage access and cross-tenant path review/tests.
- Server-only secret review.
- Security and performance advisor reruns.
- Owner-facing audit visibility verification.
- Exact source/live migration alignment for the Gate 3 database change.

Blocking requirement:
- Enable Supabase leaked-password protection. Current Supabase plan is Free; this feature requires Pro or above according to Supabase documentation.

## NEXT EXACT ACTION

Upgrade the Supabase organization/project to a plan that supports leaked-password protection, then enable leaked-password protection in Supabase Auth. After that, rerun the Security Advisor, verify the warning is cleared, update this checkpoint to Gate 3 PASS, and only then begin Gate 4 — Customer quote delivery.
