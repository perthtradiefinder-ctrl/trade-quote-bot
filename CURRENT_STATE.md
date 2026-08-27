# CURRENT_STATE

Last verified: 2026-08-27

## CURRENT GATE

Gate 2 — CI/CD and production deployment: PASS.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Gate 1 — source-of-truth reconciliation: PASS.
- Gate 1 source/live migration parity remains 34/34 exact version, name, and migration statement bytes.
- Gate 2 deployment workflow changes were merged through PR #12 and corrective PR #13.
- Verified and deployed application SHA: `54dc13e44db5941d2334c1b96cd108feedc3c601`.
- Gate 2 checkpoint commit is documentation-only and uses `[skip ci]`; production remains intentionally pinned to the verified application SHA above.

## GATE 2 FINDINGS AND FIXES

- Historical GitHub → Netlify production attempts reached the deploy step with a non-empty `NETLIFY_AUTH_TOKEN` but failed with `JSONHTTPError: Forbidden`.
- The GitHub-built Vite artifact did not receive the browser-safe `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` values required by `src/lib/supabase.ts`; the workflow now supplies those production browser-safe values during the verified build. No server-only secret is exposed through a `VITE_` variable.
- Production deployment now uses `netlify deploy --no-build` so Netlify does not rebuild a different frontend artifact after GitHub verification.
- The first Gate 2 production run after PR #12 exposed a second deployment defect: Netlify function bundling ran during deploy but the uploaded artifact omitted shared `lib/` dependencies. That run correctly failed before publishing a replacement production deploy.
- PR #13 moved Netlify function bundling into the verify job with `netlify functions:build`; the resulting prebuilt functions are packaged with the verified production artifact and deployed with the static artifact.
- The deployment job verifies `dist/build-sha.txt` equals `GITHUB_SHA` before deployment and then verifies the live production `/build-sha.txt` equals the same SHA after deployment.

## VERIFICATION

Final Gate 2 main SHA `54dc13e44db5941d2334c1b96cd108feedc3c601`:

- QuickQuote CI/CD run `33062221915`: PASS.
- `npm ci --no-audit --no-fund`: PASS.
- `npm test`: PASS.
- `npm run build`: PASS.
- Netlify function prebuild: PASS.
- Verified artifact SHA stamp: PASS.
- Production deploy job: PASS.
- Live production SHA check: PASS; production served `54dc13e44db5941d2334c1b96cd108feedc3c601` from `/build-sha.txt`.
- Production root HTTP check in the deployment workflow: PASS.
- PR #13 candidate verification run `33061967533`: PASS.
- Gate 1 Database Replay on the PR #13 candidate, run `33061967410`: PASS.

## SUPABASE PRODUCTION

- Live Supabase project: `pijkrcctijgzyatysltt`.
- Production Supabase was not modified during Gate 2.
- Gate 1 migration parity remains the authoritative database baseline.

## NETLIFY PRODUCTION

- Site ID: `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.
- Production URL: `https://quickquote-paving-hardscapes.netlify.app`.
- Current production deploy ID: `6a900ea10243459227ff0f39`.
- Deploy state: `ready`.
- Deploy context: `production`.
- Deploy title: `QuickQuote 54dc13e44db5941d2334c1b96cd108feedc3c601`.
- Deployed application SHA: `54dc13e44db5941d2334c1b96cd108feedc3c601`.
- Netlify API `commit_ref` is null because this is an exact-artifact CLI/API deploy; production SHA identity is independently and deterministically proven by the deploy title plus the live `/build-sha.txt` verification.
- Functions `calculate-quote` and `extract-job` are present in the ready production deploy.

## GATE 2 STATUS

Gate 2 acceptance criteria are satisfied:

- GitHub → Netlify production deployment succeeds.
- Tests pass before deployment.
- Build passes before deployment.
- Netlify functions are built before deployment.
- Production deploys the exact verified GitHub artifact without rebuilding it.
- Production SHA is identifiable and checked live after deployment.

No remaining Gate 2 blocker.

## NEXT EXACT ACTION

Gate 3 — Production security. Review Supabase Auth/security settings, RLS, SECURITY DEFINER grants, Storage access, and server-only secrets. Fix material findings without weakening tenant isolation. Do not start Gate 4 or any later gate until Gate 3 passes.
