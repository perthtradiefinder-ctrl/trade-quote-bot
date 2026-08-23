# Quote Agent architecture decisions — V1

## AD-001 — GitHub source of truth

All application code, database migrations, pricing rules and automated tests live in this private repository. Provider dashboards hold secrets and deployment configuration only.

## AD-002 — Multi-business isolation

Every record will be scoped by `business_id`: customers, price books, suppliers, templates, quotes, files and audit history. Stage 2 will enforce membership plus PostgreSQL Row Level Security, with denial tests across businesses.

## AD-003 — Deterministic, versioned pricing

The pricing engine accepts validated structured inputs plus approved business settings and price-book items. It creates an immutable calculation input snapshot and calculation version. Accepted quotes are never recalculated or silently changed.

## AD-004 — Money, tax and precision

All money is stored in integer Australian cents. Quantities and rates have explicit units and decimal-safe precision. GST is explicit (normally 10%) and is never inferred by AI.

## AD-005 — AI limits

AI may extract structured scope from text, voice and photos. If a price-critical input is absent it must request clarification. AI never calculates quantities, costs, markups, margins, GST or final price.

## AD-006 — V1 boundary

V1 is quote creation, review, acceptance and Xero handoff. Excluded: payroll, complete accounting, GPS/fleet, advanced scheduling, inventory warehouses, full CRM and native apps.
