# Stage 10 authenticated application API

## Stage result

QuickQuote now has authenticated, channel-neutral write boundaries for customers, jobs and immutable quote versions. Every write derives the caller from `auth.uid()`, rechecks the active business role inside PostgreSQL and uses an idempotency key to make repeated phone taps safe.

Status: **approved by Norm on 24 August 2026**.

## API contract

The Netlify route is `POST /api/application/:resource`, where `:resource` is one of `customer`, `job` or `quote-version`. A request must contain:

- a verified Supabase bearer session;
- a body `businessId` belonging to the signed-in user;
- a UUID in the `Idempotency-Key` header; and
- the resource payload expected by the matching PostgreSQL RPC.

The server verifies the bearer token with Supabase Auth, checks the requested business against active memberships, and calls the database with the same user-scoped client. No service-role key is used by this path.

The RPCs are:

- `api_upsert_customer(business_id, idempotency_key, customer)`;
- `api_upsert_job(business_id, idempotency_key, job)`; and
- `api_create_quote_version(business_id, idempotency_key, customer_id, job_id, calculation, document)`.

Owners, admins and estimators can write. Viewers remain read-only. The role matrix and tenant membership are checked again inside every RPC, so changing a URL or request body cannot grant access.

## Idempotency and atomicity

`api_idempotency_keys` is tenant- and actor-scoped by its composite primary key. It has forced RLS, an explicit restrictive client-deny policy and no client table grant. RPCs hash normalized requests, return the already-saved response for an identical retry and reject reuse of a key with different input.

The idempotency record, domain write, audit event and quote snapshot share one PostgreSQL transaction. A failed validation rolls everything back. Duplicate submissions therefore do not create duplicate customers, jobs, quotes, versions, snapshots or audit events.

## Deterministic quote validation

The quote RPC never trusts browser totals. Before writing, PostgreSQL:

- requires the contractor's `quantitiesConfirmed: true` decision;
- resolves every line to an immutable price-book item version in the active business;
- rejects inactive, missing, foreign or altered versions and rates;
- reproduces `pricing-v1` quantity microunits, waste, cost, markup, GST, deposit, profit and totals with integer-cent half-up rounding;
- reconstructs the canonical pricing input and SHA-256 input hash;
- compares the complete supplied calculation with the database result; and
- writes the pricing snapshot, quote version and version lines only after the comparison succeeds.

Accepted quotes still reject new versions. Each successful quote version records the actor, pricing input hash and quantity-confirmation evidence in the business audit log.

## Bounded errors and diagnostics

Public responses contain only a request ID and a bounded code: `INVALID_REQUEST`, `ACCESS_DENIED`, `CONFLICT`, `QUOTE_LOCKED` or `API_UNAVAILABLE`. Database codes and a truncated diagnostic message are written only to server logs; request payloads, access tokens and secrets are not logged. Request bodies are capped at 256,000 bytes in this stage.

## Files

- `supabase/migrations/202608240014_stage10_authenticated_application_api.sql` — ledger, helpers and authenticated RPCs.
- `supabase/migrations/202608240015_stage10_idempotency_deny_policy.sql` — explicit restrictive RLS denial for the internal ledger.
- `supabase/tests/202608240014_stage10_authenticated_application_api.test.sql` — live pgTAP authorization, isolation, idempotency and tamper coverage.
- `lib/application-api.ts` — channel-neutral RPC adapter, input bounds and safe error mapping.
- `lib/server-auth.ts` — returns the verified user-scoped client after membership enforcement.
- `netlify/quickquote-functions/application-api.mts` — protected Netlify write endpoint.
- `test/application-api.test.ts` — focused request, routing, RPC and error tests.
- `scripts/verify-stage10-application-api.mjs` — structural security verifier.

## Verified evidence — 24 August 2026

- Supabase recorded migration `20260824025905_stage10_authenticated_application_api`.
- Supabase recorded hardening migration `20260824030328_stage10_idempotency_deny_policy`.
- The live pgTAP transaction passes 47/47 checks and rolls back all fixture data.
- The focused application API suite passes 12/12 tests.
- The Stage 9 authentication suite continues to pass 15/15 tests.
- The quote gate reproduces the `pricing-v1` SHA-256 input hash exactly in PostgreSQL.
- Owner, admin and estimator writes pass; viewer, anonymous and cross-tenant writes fail.
- Duplicate customer, job and quote submissions create one record and one audit event.
- Altered totals, altered price-book versions and unconfirmed quantities fail before any quote or snapshot is appended.
- The Supabase security advisor no longer reports an RLS-without-policy notice for the idempotency ledger. It does identify the authenticated write RPCs as `SECURITY DEFINER`; this is intentional for the narrow transactional API, and every such function pins an empty search path, derives `auth.uid()` and checks the tenant role before touching data. The complete function review remains a Stage 20 gate.
- Performance advisor notices are limited to unused indexes in this pre-traffic project; no Stage 10 index is being removed before realistic query statistics exist.

## Approval record

Norm approved Stage 10 on 24 August 2026 after reviewing the authenticated application API and test evidence. Stage 11 remains a separate build stage and will add the mobile React application shell when Norm authorizes work to proceed.
