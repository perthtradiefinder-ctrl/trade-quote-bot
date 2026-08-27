# CURRENT_STATE

Last verified: 2026-08-27

## CURRENT GATE

Gate 1 — Source-of-truth reconciliation: CORRECTION IN PROGRESS. Do not start Gate 2.

## SOURCE BASELINE

- Repository: `perthtradiefinder-ctrl/trade-quote-bot`.
- Earlier Gate 1 PR #10 was merged, but a post-merge exact-history recheck found timestamp and byte-level migration drift that must be corrected before Gate 1 can pass.
- Main before this correction branch: `0272a01b3f7a45f260f6fd4965de50e148e7d649`.
- Correction branch: `gate1/exact-live-history-correction-20260827`.
- Live Supabase project: `pijkrcctijgzyatysltt`.
- Authoritative live migration history: 34 entries.

## CORRECTION REQUIRED

- The first 13 source migration filenames must use the exact live Supabase migration versions, not approximate timestamps.
- Stage 2 multi-business security must use the exact live migration bytes.
- `pricing_v2_quantity_scale_compatibility`, `quote_quantity_business_defaults`, and `material_purchase_rules` must use the exact live migration bytes.
- Stage 2–7 repository verifier paths must point to the exact live-version migration filenames.
- No production Supabase changes are required for this correction.

## LAST VERIFIED TESTS

The previous candidate passed repository tests, build, clean local Supabase replay, and pgTAP tests, but that does not close Gate 1 because exact source/live history drift was subsequently found.

## SUPABASE PRODUCTION

Production Supabase remains unchanged. Live migration history remains the operational source of truth until this correction is merged and verified.

## NETLIFY PRODUCTION

No Netlify production change is permitted during this correction. Last verified production deploy remains `6a8f166bccd07571b59d74d0` on site `5b1061cd-057a-4dfe-a24e-54d8c76c698c`.

## BLOCKERS

Gate 1 remains blocked until the correction branch exactly matches all 34 live migration version/name pairs and exact live migration bytes, then passes repository tests, build, clean database replay, and pgTAP tests.

## NEXT EXACT ACTION

Commit the exact-history correction, run both Gate 1 verification workflows, compare the resulting 34-file source manifest byte-for-byte with live Supabase, and merge only if all checks pass. Do not start Gate 2.
