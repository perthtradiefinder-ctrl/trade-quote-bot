# QuickQuote — Paving & Hardscapes

Mobile-first quoting software for paving and hardscape contractors.

QuickQuote is built around one non-negotiable rule:

> AI may interpret job information. AI does not invent financial calculations.

All quantities, waste, costs, sell prices, markup, margin, GST, deposits and quote totals are produced by deterministic code and independently validated before quote persistence.

## Current V1 stack

- React
- TypeScript
- Vite
- Tailwind CSS
- Supabase / PostgreSQL
- Supabase Auth
- Netlify
- GitHub Actions
- deterministic `pricing-v2` engine
- deterministic paving quantity engine

## Current workflow

1. Sign in with Supabase Auth.
2. Select the active business.
3. Create or select a customer.
4. Create or select a job/site.
5. Enter paving measurements.
6. Enter business-approved physical conversion factors where required.
7. Confirm calculated physical quantities.
8. Select approved price-book items.
9. Add labour, equipment and disposal where applicable.
10. Run the deterministic pricing engine.
11. Review internal cost, sell, gross profit and gross margin.
12. Persist the quote only after Supabase independently validates the calculation.
13. Review the customer-safe quote preview.

## Pricing safety contract

- Current frontend calculations use `pricing-v2`.
- `pricing-v2` quantity precision is 100,000 units per whole unit, up to five decimal places.
- Price-book waste is applied by the pricing engine, not by the paving quantity engine.
- Physical compaction/order factors are explicit business inputs and are not silently guessed.
- Markup and margin are separate calculations.
- Money is stored and calculated in integer cents.
- Accepted quotes must not be silently recalculated or replaced.
- Historical price-book versions and pricing snapshots remain immutable evidence.

## Frontend

The production frontend lives under `src/`.

Important routes include:

- `/` — dashboard
- `/customers` — customers
- `/customers/:customerId` — customer jobs
- `/jobs/:jobId` — job detail
- `/quotes/new` — deterministic paving quote workflow
- `/quotes/:quoteId` — internal profitability and customer preview
- `/price-book` — approved private business pricing
- `/settings` — business pricing defaults

Price-book and pricing-setting write controls are limited to business owners/admins and remain database-enforced.

## Netlify

`netlify.toml` publishes the Vite `dist` directory and deploys only the channel-neutral functions in:

`netlify/quickquote-functions/`

The legacy Telegram function directory is not part of the active Netlify functions configuration.

Required browser build variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Never expose a Supabase service-role key through a `VITE_` variable.

Additional server-only secrets such as Resend, Xero or OpenAI credentials should be added only when the related server workflow is enabled.

## Local development

```bash
npm ci
npm run dev
```

Production verification:

```bash
npm test
npm run build
```

GitHub Actions runs the same verification on `main` and pull requests.

## Automated verification

The repository includes checks for:

- multi-business security foundations
- pricing formulas
- markup versus margin
- GST
- deposits
- fixed-sell and cost-plus pricing
- deterministic hashing
- paving excavation/base/bedding/edging quantities
- quantity precision and rounding
- no double application of waste
- quote-domain persistence behaviour
- frontend safety constraints
- production TypeScript/Vite build

## Source of truth

GitHub is the source of truth for application code.

The live Supabase project contains additional later-stage database migrations beyond the earlier migration files currently preserved in this repository. Those migrations should be backfilled from exact live definitions/history before treating a fresh database replay as production-complete. Do not reconstruct them from guesses.

## V1 release gate

A production release should prove this flow end-to-end:

65 m² paving job → deterministic quantities → approved price book → cost/profit review → deterministic customer price → persisted quote → customer delivery/acceptance → Xero draft invoice.

The first half of that flow is implemented and tested. Customer delivery/acceptance and Xero transport must use the existing audited database contracts rather than bypassing them.
