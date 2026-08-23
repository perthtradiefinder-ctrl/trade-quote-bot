# Stage 4 business profile runbook

## Scope

Stage 4 adds one tenant-scoped business profile per business. It stores legal and contact details, Australian ABN and address fields, GST registration and rate, quote validity, quote prefix, payment terms and a future storage path for the business logo.

No quote calculations or pricing formulas are introduced in this stage.

## Security model

- Active business members can read their profile.
- Only owners and admins can create or update it.
- Browser clients receive no direct insert, update or delete table privileges.
- `upsert_business_profile(...)` validates and normalizes inputs, performs the write and records an audit event.
- Anonymous execution and cross-business writes are denied.
- Current profile values may be changed, but accepted quotes must later retain immutable snapshots of the values used when they were issued.

## Verification

Run `npm run test:database:stage4`, apply `202608240006_stage4_business_profiles.sql`, then execute `202608240006_stage4_business_profiles.test.sql` with pgTAP.

The database gate requires all 24 tests to pass and the transaction to roll back its fixture data.
