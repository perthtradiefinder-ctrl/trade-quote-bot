# Stage 9 authentication and business access

## Stage result

QuickQuote now has a framework-neutral authentication and tenant-access boundary ready for the React shell in Stage 11. Supabase Auth provides passwordless email sign-in. PostgreSQL RLS and the signed-in user's active memberships remain authoritative for business access.

Status: **built and tested; awaiting Norm's Stage 9 approval**.

## Locked choices

- Email passwordless sign-in supports Supabase magic links and six-digit email OTPs through the same `signInWithOtp` flow.
- Automatic sign-up is disabled. A person must already be an invited QuickQuote user before a login email is sent.
- Browser clients use only the Supabase publishable key and PKCE session handling.
- Server routes receive a bearer access token, verify it with `auth.getUser(accessToken)`, and then use a user-scoped Supabase client so RLS remains active.
- The service-role key is neither required nor accepted by the Stage 9 code.
- Active memberships are loaded by `get_my_active_business_memberships()`. The RPC accepts no user ID or business ID, uses `auth.uid()`, runs as `security invoker`, and returns active businesses only.
- One active membership is selected automatically. Multiple memberships require an explicit selector choice. A requested business outside the returned memberships fails with `BUSINESS_FORBIDDEN`.
- Signed-out, malformed and expired access tokens return to login through a bounded `401` response. They never fall through to a business route.

## Files

- `lib/auth-access.ts` — passwordless login, OTP verification, membership loading and protected-route decisions.
- `lib/supabase-clients.ts` — separately configured browser and server user clients using publishable keys only.
- `lib/server-auth.ts` — bearer parsing, server-side user verification and business-selection enforcement.
- `netlify/quickquote-functions/auth-context.mts` — protected read-only session context endpoint for the future application shell.
- `netlify.toml` — deploys only the QuickQuote function directory on Node 22, excluding the incomplete legacy Telegram function from the release.
- `supabase/migrations/202608240013_stage9_auth_business_access.sql` — active-membership RPC.
- `supabase/tests/202608240013_stage9_auth_business_access.test.sql` — pgTAP tenant and authorization coverage.
- `test/auth-access.test.ts` — focused passwordless, expiry, selector and tampering tests.

## Supabase dashboard configuration

Before browser acceptance testing, configure:

1. Authentication → URL Configuration: production Site URL plus preview and local redirect URLs.
2. Authentication → Providers → Email: email enabled.
3. Keep automatic user creation disabled in application calls with `shouldCreateUser: false`.
4. Choose the email template:
   - retain `{{ .ConfirmationURL }}` for magic links; or
   - use `{{ .Token }}` for a six-digit OTP.
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the future browser build.
6. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for Netlify Functions.
7. Do not create a frontend environment variable for a service-role or secret key.

The default Supabase SMTP service is suitable only for controlled development. Transactional delivery configuration remains Stage 16.

## Test gate

Run:

```bash
npm run test:auth-access
npm run test:database:stage9
npm test
```

Evidence required:

- signed-out and invalid sessions receive `401`;
- expired browser sessions route to login;
- an active owner can load the correct business;
- multiple active businesses require a deliberate selection;
- changing a URL or request business ID cannot cross tenants;
- inactive memberships and suspended businesses are excluded;
- the membership RPC is stable, `security invoker`, takes no identity parameters and is unavailable to `anon`;
- the frontend dependency is pinned and no service-role key appears in browser code.

## Verified evidence — 24 August 2026

- The focused TypeScript suite passes 15/15 authentication, expiry, selector and tampering tests.
- The Stage 9 structural verifier passes 69 checks.
- The live pgTAP fixture passes 18/18 checks and rolls back its test data.
- The live owner membership resolves only Perth Paving and Landscapes with the `owner` role.
- Supabase recorded migration `20260824021150_stage9_auth_business_access`.
- Post-migration Supabase advisors report no warning for `get_my_active_business_memberships()`.
- Existing security-definer advisor warnings belong to intentional earlier-stage write RPCs and remain scheduled for the full Stage 20 review.
- The Netlify CLI successfully builds `auth-context.zip` from only `netlify/quickquote-functions`.
- The compiled QuickQuote handler contains no Telegram, Google, OpenAI or service-role environment reference.
- `npm audit --omit=dev` reports zero known production vulnerabilities.
- The complete Stage 1–9 regression suite passes: 21/21 pricing tests, 7/7 quote repository tests, 15/15 Stage 9 unit tests, and every static stage verifier.

## Approval gate

Stage 10 must not begin until Norm reviews and approves this Stage 9 authentication boundary. Stage 10 will add authenticated customer, job and quote write RPCs; those writes are intentionally absent here.
