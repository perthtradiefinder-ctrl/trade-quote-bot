# Stage 6 deterministic pricing engine

## Boundary

`lib/pricing.ts` is the only approved V1 financial calculation path. AI may propose structured quantities, but the contractor must confirm price-critical inputs before they enter this function. AI does not calculate costs, sell prices, markup, GST, deposits, profit or totals.

## Numeric rules

- Input money is integer Australian cents excluding GST.
- Input quantities are decimal strings with no more than five decimal places. They are converted to integer hundred-thousandths before arithmetic.
- Basis points use 10,000 as 100%. A 30% markup is `3000` basis points.
- All intermediate arithmetic uses `BigInt`.
- Division rounds to the nearest integer with halves rounded up. Negative margin output rounds symmetrically away from zero at the half.
- JavaScript floating-point values are used only when converting final cents to legacy display or Google Sheet values.

## Formula order

For each line:

1. `cost quantity = base quantity x (1 + waste basis points / 10,000)`
2. `line cost = cost quantity x unit cost`
3. For `cost_plus`: `line sell ex GST = line cost x (1 + markup basis points / 10,000)`
4. For `fixed_sell`: `line sell ex GST = base quantity x fixed unit sell rate`
5. `line GST = line sell ex GST x GST rate` only when the business is GST registered and the line is GST applicable
6. Quote subtotal, GST and total are sums of the rounded line results

Waste affects known cost quantity. It does not silently increase the customer quantity on a fixed-sell line. A cost-plus line uses the waste-adjusted cost before markup.

## Deposit, profit and margin

- Deposit is calculated from GST-inclusive totals for explicitly eligible item types. Its percentage must be supplied as basis points; the engine does not invent one.
- Profit and margin are returned only when every line has a known cost.
- `gross profit ex GST = subtotal ex GST - total cost ex GST`
- `gross margin basis points = gross profit / subtotal ex GST x 10,000`
- Negative profit and margin remain visible.

Approved defaults live in `business_pricing_settings`. Markup defaults to 30% (`3000` basis points). The material deposit defaults to 0% until an owner/admin explicitly configures it; the engine never invents a deposit percentage.

## Versioning and snapshots

Every new engine result includes `pricing-v2`, a normalized input snapshot and a SHA-256 input hash. `pricing-v2` defines quantity arithmetic at integer hundred-thousandths with a maximum of five decimal places. The Supabase persistence RPC remains backward-compatible with stored or legacy `pricing-v1` calculations, which retain the original millionth-scale contract; it does not reinterpret old snapshots as `pricing-v2`.

The trusted server may append the result to `pricing_calculation_snapshots`. That table permits inserts but blocks updates and deletes, including accidental privileged updates through an immutability trigger. Existing quote snapshots retain the engine version that produced them and are never recalculated in place.

Price-book item source versions are part of production inputs. The Telegram Google Sheet adapter is marked `legacy_rate_card`, uses deterministic fixed-sell arithmetic, and remains contractor-review-only until Supabase price-book loading replaces it.

## Gate

Run `npm run test:pricing`, the Stage 6 verifier and the pgTAP snapshot test. Every formula change requires a new engine version and updated golden tests. Existing accepted quote snapshots must never be recalculated in place.
