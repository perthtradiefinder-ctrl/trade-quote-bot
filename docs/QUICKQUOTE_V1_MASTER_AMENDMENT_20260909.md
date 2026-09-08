# QUICKQUOTE V1 MASTER — APPROVED SCOPE AMENDMENT

Approved: 9 September 2026 (Australia/Perth)
Applies to: QuickQuote — Paving & Hardscapes V1

This amendment records an explicit product decision made by the product owner and supersedes only the conflicting Gate 4 customer-delivery requirements in QUICKQUOTE_V1_MASTER Version 1.0. All other non-conflicting requirements, release gates, deterministic pricing rules, security rules, quote immutability requirements, Xero requirements, golden E2E requirements and scope controls remain unchanged.

## Gate 4 — revised customer quote output

QuickQuote V1 will not send customer quote emails.

The required Gate 4 workflow is now:

saved immutable quote version
→ customer-safe preview
→ immutable PDF artifact
→ customer-safe JPEG export
→ estimator download and/or device-native share.

Required behavior:

- PDF content must be generated only from the exact saved immutable quote version.
- The first persisted PDF for a quote version remains immutable and checksum-verified on reuse.
- JPEG content must be rendered from the exact saved immutable quote-version bundle and must fail closed if customer-safe grouped totals do not equal the saved deterministic total.
- PDF and JPEG must not expose internal cost, gross profit, gross margin, markup, supplier/internal SKU detail or other internal-only pricing data.
- Customer totals, GST, deposit, scope, assumptions, exclusions, payment terms and validity must come from the saved version; they must not be recalculated by AI.
- The estimator must be able to download PDF and JPEG files on a phone.
- Where the browser/OS supports native file sharing, QuickQuote may invoke the device share sheet. This is local device sharing initiated by the estimator, not QuickQuote email delivery.
- If native file sharing is unavailable, the app must fall back to downloading the files.

## Removed from Gate 4 / V1 delivery requirements

The following are no longer required for QuickQuote V1 Gate 4:

- Resend production configuration.
- RESEND_API_KEY.
- QUOTE_EMAIL_FROM.
- customer email transport.
- email delivery idempotency.
- email delivery records as a required user workflow.
- emailed secure customer quote links.
- QUOTE_PUBLIC_BASE_URL as a Gate 4 requirement.

Existing database tables, RPCs or storage structures created for earlier email/public-link designs must not be destructively removed merely because they are no longer required. They may remain unused until a later deliberate cleanup or future feature decision.

## Gate 5 remains separate

This amendment does not implement or redefine Gate 5 customer response behavior. Accept / Decline / Question must not be started as part of Gate 4. Any future Gate 5 design must preserve exact quote-version immutability and must be formally specified before implementation.

## Infrastructure decision

Keep the existing QuickQuote GitHub repository, Netlify site and Supabase project. Do not create replacement QuickQuote accounts or rebuild the production stack for fresh free-tier credits.
