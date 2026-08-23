# Stage 7 customer, job and quote domain

## Boundary

Stage 7 stores the commercial document produced by the deterministic pricing engine. It does not add a customer-facing UI or public acceptance link. Google Drive and Sheets remain an operational mirror while Supabase becomes the trusted quote record when the server integration is configured.

## Domain model

- `customers` and `jobs` are tenant-scoped mutable records with stable external IDs for the Telegram and Google Drive workflow.
- `quotes` is the mutable lifecycle container and owns the business quote number.
- `quote_versions` is append-only and points to exactly one immutable pricing calculation snapshot.
- `quote_version_lines` snapshots the exact approved price-book item version, quantity, rates and deterministic line result.
- `quote_acceptances` is append-only evidence identifying the accepted quote version.
- Cross-business relationships use composite tenant foreign keys. A line cannot reference another business's price-book version.

All six public tables use forced RLS. Active business members have read access. Authenticated clients have no direct write privileges. The trusted server can mutate customer, job and quote containers and can only append versions, lines and acceptances.

## Transactional write path

`persist_quote_draft` is a service-role-only, security-invoker RPC. One transaction:

1. verifies the active business actor;
2. verifies every line references an approved price-book version from that business;
3. reconciles line totals with the pricing result;
4. upserts the external customer and job;
5. appends the pricing snapshot, quote version and quote lines;
6. advances the quote container and writes an audit event.

If any step fails, no partial quote is stored. A quote with an acceptance record cannot receive another version.

## Contractor confirmation

The Supabase Telegram path never prices AI-derived photo measurements. Voice text can be interpreted into proposed price-book lines and quantities, but the bot first displays those inputs and requires the contractor to tap `Confirm & Calculate`. Cancellation performs no pricing and stores no quote.

After confirmation, the server reloads the current approved business profile, pricing settings and price-book versions, runs `pricing-v1`, and passes the exact frozen result to the transactional RPC. AI receives final totals only after deterministic calculation.

## Activation

The server integration activates only when all three variables are configured together:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_BUSINESS_ID`

The service-role key remains server-only. With none of these variables present, the existing Google RateCard draft path remains active and no trusted Supabase quote is claimed. A real business, owner membership, business profile and approved price-book item are required before activation.

## Acceptance

`accept_quote_version` allows an active owner, admin or estimator to record an external acceptance of the current version. It writes an immutable acceptance row, changes the quote and job lifecycle state, and audits the action. A later customer link must call a separate authenticated boundary; Stage 7 does not make quote data anonymous.

## Gate

Run the Stage 7 verifier, the quote repository tests and the 58-check pgTAP test. Before activation, apply both migrations, run Supabase security and performance advisors, then configure the three Netlify variables only after the business ID and price book exist.
