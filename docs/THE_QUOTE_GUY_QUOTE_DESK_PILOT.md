# The Quote Guy — Quote Desk pilot (21 October 2026)

**Status:** Review build on feature branch; not a released marketplace.

## Purpose
Run the first contractor-brought-lead service while reusing QuickQuote / MakQuote as the deterministic private quoting engine. This is not a homeowner three-contractor comparison or independent partner signup yet.

## Assisted intake workflow
1. Sign in under the intended contractor business. The Quote Desk page is at **More → Quote Desk · Pilot**.
2. Verify that business has its own approved price book. Never reuse another contractor's rates.
3. Obtain customer permission to capture contact and job details. Enter contact details and a complete WA job address.
4. Enter job type, site scope and known area. If measurements are not confirmed, leave confirmation unchecked; the quote amount is never automatically calculated.
5. Upload up to three site photos if available. Existing tenant-scoped storage is used.
6. Confirmed area moves to the quote builder and still requires estimator quantity confirmation. Unconfirmed area moves to job detail for measurement/site-visit follow-up.
7. Review materials, excavation, base, bedding, labour, disposal, waste, GST, exclusions and approved price-book versions; create draft.
8. **Pilot manual contractor approval gate:** Obtain documented signoff of exact immutable quote version, customer-safe scope, price, GST, terms and exclusions **before** any customer share/send. Approval recording inside this screen is not yet implemented.
9. Share the approved customer-facing quote only; record accept/decline/questions. Operator service fees remain manually tracked under separately agreed written terms.

## Guardrails
- No automatic quote authorisation, outbound email, referral fees or cross-business browsing from this feature.
- No partner-account creation or three-contractor matching in this build.
- Customer acceptance is not contractor approval.
- Reuse tenant-scoped secured RPCs; never bypass row-level security.
- AI may help describe a job but not invent financial quantities.
- Photos and notes cannot replace measured quantities or required site inspection.
- Intake does not replace safety checks, WA contract/registration obligations or insurance.
- JPEG/PNG/WebP uploads, up to three, under 10 MB each; test storage permissions before pilot.
- If a job saved but a photo failed, do not resubmit the same intake. Use the saved-job link.
- Do not commit sensitive credentials.

## Release gates
- Run: npm ci; npm run test:quote-desk; npm test; npm run build.
- Reconcile live Supabase migrations before any database schema modifications.
- Verify separate contractor accounts cannot see each other's data.
- Verify confirmed versus unconfirmed measurements and explicit estimator checks.
- Verify one 45 m² paving job from intake through draft, approved pricing and customer-safe PDF.
- Record contractor approval evidence **before** manually sending a quote.
- Test on iPhone Safari and desktop, including file uploads and partial failures.
- Verify actual CI result and deployed Git commit parity. Do not merge or deploy this PR before verification.

## Next slices
1. Immutable contractor quote review and approval; block customer delivery until signed off.
2. Auditable customer quote delivery and manual Quote Desk preparation-fee ledger.
3. Partner onboarding and private account verification.
4. Homeowner intake and up to three independently prepared contractor quotes.
