# V1 release acceptance checklist

This is the sign-off list for the first production release of QuickQuote — Paving & Hardscapes. A checked item requires evidence from the named test, deployment or business owner. AI intake, supplier updates and Xero are optional enhancements and do not block the core Stages 8–16 release.

## Stage 8 handoff status

- [x] `REL-001` Release channel is mobile web, not a native app.
- [x] `REL-002` Telegram is excluded from the release workflow and has no fallback role.
- [x] `REL-003` Owner create-and-send, customer response and follow-up workflows are explicit.
- [x] `REL-004` Every wireframe screen maps to a real action.
- [x] `REL-005` The core workflow has no dependency on AI, voice, photos, supplier automation or Xero.
- [x] `REL-006` A 375-pixel low-fidelity phone prototype exists with 44-pixel controls and overflow protection.
- [x] `REL-007` Norm approved **QuickQuote — Paving & Hardscapes** as the business-facing product name.
- [x] `REL-008` Norm approved the temporary **QUICKQUOTE** text logo and **Professional quotes built on site.** tagline.
- [ ] `REL-009` Norm approved online customer acceptance for V1.

## Product and workflow

- [ ] `REL-010` An owner can complete login → customer → job → quote → calculate → preview → send → follow-up on a 375-pixel phone without assistance.
- [ ] `REL-011` A customer can view the exact sent version and choose Accept, Decline or Ask a question on a phone.
- [ ] `REL-012` Every failure state gives a specific recovery action and preserves already-saved work.
- [ ] `REL-013` No screen or message implies that AI calculated a commercial value.
- [ ] `REL-014` Telegram, payroll, full accounting, fleet, advanced scheduling, warehouse inventory and full CRM remain outside V1.

## Authentication and tenant access

- [ ] `REL-020` Signed-out and expired sessions cannot access business data.
- [ ] `REL-021` Active owners, admins and estimators receive only the permissions in the security contract.
- [ ] `REL-022` Changing a business ID in a URL, form or request body cannot cross tenants.
- [ ] `REL-023` Multi-business users can deliberately select an active membership and see the current business clearly.
- [ ] `REL-024` Every privileged server action verifies the signed-in user and business role.
- [ ] `REL-025` The Supabase service-role key is absent from browser bundles, source maps and logs.

## Business settings and approved rates

- [ ] `REL-030` The business owner approved identity, GST, markup, payment terms, validity and minimum-charge settings.
- [ ] `REL-031` The live price book contains only business-approved active versions.
- [ ] `REL-032` Revising a rate creates a new immutable version and requires explicit activation.
- [ ] `REL-033` Historical and accepted quotes still resolve their original price-book versions after settings or rate changes.
- [ ] `REL-034` Markup and margin examples pass automated tests and are labelled unambiguously in the UI.

## Customers, jobs and files

- [ ] `REL-040` Customer and job creation, editing, search and duplicate warnings pass tenant-isolation tests.
- [ ] `REL-041` Job address, service, site notes and status remain linked to the intended customer and business.
- [ ] `REL-042` Private photos and files require short-lived signed access and cannot be enumerated across businesses.
- [ ] `REL-043` Material customer and job changes create an audit event.

## Deterministic quote builder

- [ ] `REL-050` The contractor explicitly confirms every price-critical quantity before calculation.
- [ ] `REL-051` Every line references one approved immutable price-book version from the active business.
- [ ] `REL-052` All money, markup, GST, deposits and totals are calculated by `pricing-v1` in integer cents.
- [ ] `REL-053` Browser displays exactly match the trusted pricing snapshot for automated fixtures and ten pilot quotes.
- [ ] `REL-054` Refreshing or reopening a draft reproduces the same input hash and totals.
- [ ] `REL-055` Tampered rates, quantities, business IDs and version numbers fail atomically.
- [ ] `REL-056` Editing a calculated quote creates a new immutable version.
- [ ] `REL-057` An accepted quote cannot be revised, recalculated, voided silently or replaced by a hidden version.
- [ ] `REL-058` Internal cost and profit never appear in customer previews, PDFs, emails or public responses.

## Quote preview, document and delivery

- [ ] `REL-060` The customer preview and PDF show business, customer, job, scope, assumptions, exclusions, GST, total, validity and payment terms.
- [ ] `REL-061` PDF totals and commercial content match the immutable version exactly.
- [ ] `REL-062` Long descriptions and page breaks render without overlap, clipping or missing terms.
- [ ] `REL-063` Regenerating a PDF for the same version preserves commercial content and records a checksum.
- [ ] `REL-064` Send and retry actions deliver the exact saved version without recalculation or duplication.
- [ ] `REL-065` Delivery failures are visible, retryable and audited.

## Secure customer response

- [ ] `REL-070` Random acceptance tokens are expiring and stored only as hashes.
- [ ] `REL-071` A token resolves exactly one business, quote and immutable version.
- [ ] `REL-072` Expired, malformed, reused or cross-quote tokens fail without disclosing record existence.
- [ ] `REL-073` The customer sees the exact version, total and terms before any response action.
- [ ] `REL-074` Acceptance records name, email, timestamp, method and accepted version, then locks that version permanently.
- [ ] `REL-075` Decline preserves all versions and records the response safely.
- [ ] `REL-076` A question creates an audit event while the quote remains `sent`.
- [ ] `REL-077` View and response notifications identify the right business and quote without exposing secrets.

## Accessibility and responsive quality

- [ ] `REL-080` Core screens pass 375x667, 390x844 and desktop viewport checks without horizontal scrolling or clipped controls.
- [ ] `REL-081` Primary controls have at least 44x44 CSS-pixel targets.
- [ ] `REL-082` Core forms have programmatic labels, visible focus, keyboard operation and screen-reader names.
- [ ] `REL-083` Loading, empty, validation, server-error and offline-retry states are understandable without colour alone.

## Security and operations

- [ ] `REL-090` RLS, grants and security-definer functions pass tenant-isolation and authorization review.
- [ ] `REL-091` Rate limits, request-size limits and bounded public errors are active.
- [ ] `REL-092` No secret, token or private file URL appears in frontend bundles or structured logs.
- [ ] `REL-093` Production backup, restore, rollback and secret-rotation instructions have been tested in non-production.
- [ ] `REL-094` Preview and production use separate deployment settings and secrets.
- [ ] `REL-095` Monitoring identifies authentication, calculation, PDF, email and acceptance failures.
- [ ] `REL-096` Privacy, terms, support and data-deletion procedures are ready for legal review.

## Pilot and launch sign-off

- [ ] `REL-100` Perth Paving and Landscapes completed at least five realistic test customers and jobs without personal production data.
- [ ] `REL-101` At least ten test quotes were created, sent and responded to from phone-sized screens.
- [ ] `REL-102` Manual calculations and supplier invoices show zero unexplained pricing differences.
- [ ] `REL-103` Tenant tests show zero cross-business exposure.
- [ ] `REL-104` Every confusing pilot step is resolved or accepted explicitly as a known limitation.
- [ ] `REL-105` Demo rates have been replaced by business-approved live rates.
- [ ] `REL-106` The business owner signed off the pricing settings, price book, quote terms and first live quote.
- [ ] `REL-107` Production smoke test, monitoring and rollback checks passed immediately before launch.
- [ ] `REL-108` The first production week has a named reviewer and daily error/pricing review.

## Optional enhancements — not launch blockers

- [ ] `OPT-001` AI text, voice or photo suggestions remain review-only and cannot write quantities or totals.
- [ ] `OPT-002` Supplier imports create proposed versions and never activate a rate without approval.
- [ ] `OPT-003` Xero contact and draft-invoice sync is idempotent, retryable and tenant isolated.

Unchecked optional items do not prevent the Stages 8–16 core release. They must remain disabled or clearly unavailable until their own test gates pass.
