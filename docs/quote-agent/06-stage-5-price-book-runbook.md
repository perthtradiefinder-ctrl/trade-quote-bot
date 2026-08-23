# Stage 5 versioned price-book runbook

## Scope

Stage 5 stores approved price-book categories and items for each business. Rates are explicit integer Australian cents excluding GST. Units, item types, GST applicability and default waste inputs are stored as data only.

This stage does not calculate quantity, waste, markup, margin, GST or quote totals.

## Versioning rule

Every item creation or update appends an immutable row to `price_book_item_versions`. The mutable item row points to its current version. Old versions are never overwritten, allowing the pricing engine and quote snapshots to identify exactly which approved input was used.

## Security model

- Active members can read current categories, items and item history for their business.
- Only owners and admins can create or change price-book records.
- All writes use audited, schema-pinned RPCs.
- Direct table writes, anonymous access and cross-business category assignment are denied.
- Item history has no client write path.

## Verification

Run `npm run test:database:stage5`, apply `202608240007_stage5_versioned_price_book.sql`, then execute `202608240007_stage5_versioned_price_book.test.sql` with pgTAP.

The database gate requires all 33 tests to pass and the transaction to roll back its fixture data.
