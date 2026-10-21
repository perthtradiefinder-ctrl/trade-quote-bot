# The Quote Guy — Contractor-to-customer Quote Desk pilot

**Review-only build, 21 October 2026.** This PR is not merged or production-deployed. No customer contact is automated.

## Service delivered in this branch

**Intake → Quote Builder → Owner Approval → Customer Response Link → Manual Handoff Log → Customer Response.**

1. An authorised contractor owner/admin/estimator signs in under a specific contractor business.
2. More → Quote Desk · Pilot captures permitted customer contact details, WA job address, optional photographs and detailed scope.
3. Measurements are not inferred from photographs. Unverified measurements remain unprefilled until a measured quantity is available.
4. Existing QuickQuote creates the quote using only that contractor's active, approved price book, with deterministic calculation and saved version/line snapshots.
5. The contractor owner/admin enables the database quote approval gate for their business. Enabling it revokes unconsumed old response/acceptance links for that business; review existing customers first.
6. The owner/admin opens the exact current quote version, confirms scope, price/GST and terms, enters their name and explicitly approves. The PDF must be immutably saved first.
7. A version-bound approval record is stored with the authenticated user ID and timestamp. Any replacement quote version requires a new approval.
8. Customer PDF/JPEG export and native sharing remain unavailable in the new UI until approval. Browser API paths also check the approval. Database insert triggers prevent unapproved customer response links, legacy acceptance tokens and email deliveries for enrolled businesses even if someone calls an older RPC.
9. The estimator may create a 14-day response link. Creating or copying the link is NOT delivery. Use iPhone/desktop native sharing to send the link to the intended customer, then select Email, SMS, Messaging or In Person and confirm "I have sent this customer quote link". This records a separate authenticated, quote-version-bound manual handoff event.
10. Customer opens the secure tokenised quote and can Accept, Decline, or Question; the existing Gate 5 database API records immutable customer responses. The handoff record is an operator declaration, not third-party delivery confirmation.

## Limitations / release gates

- The Supabase changes exist only as source-controlled migrations. Do not turn on the new preview against the current live database until these migrations have been safely applied and verified.
- This is an assisted contractor-brought-lead quote service, not a completed three-contractor marketplace.
- Existing businesses are not automatically enrolled: they remain on their legacy behaviour until an owner/admin explicitly enables the gate. Every pilot contractor must enable it before use.
- The current legacy response-link RPC marks a quote "sent" when a link is prepared. For manual pilot delivery proof, use the manual-handoff audit record; do not interpret quote status "sent" as independent evidence an email or SMS was delivered.
- No real outbound email delivery provider is configured by this branch. Customer links may be shared manually; no live customer has been contacted or invited.
- A real independent contractor must verify business, insurance, rates, account authorisation and applicable registrations before commercial pilot.
- No AI image makeover is required for the pilot. No secrets in source, logs or customer exports.
- Privileged database functions and tenant RLS require separate security review before public accounts are allowed.
- Maintain a private operator checklist for customer consent, version signoff, actual delivery and fees.

## Automated verification

The repository CI runs npm tests including Quote Desk intake and static contract checks, a TypeScript/Vite build, and function validation. Separate fresh Supabase migration replay and pgTAP tests exercise:
- owner/admin approval rights, estimator and foreign-tenant denial;
- database block on customer link generation before approval;
- version-bound approval record and permitted link generation afterward;
- customer view and question-response persistence;
- manual send-confirmation evidence tied to the same quote version.

**This is not a physical iPhone or production end-to-end acceptance test.** The final release gate requires synthetic UAT after a nonproduction/staging schema is ready: create a 45 m² job in browser, confirm price-book arithmetic, PDF checksum and business privacy; have an owner approve; share a test link to a controlled test inbox/phone; record actual handoff; open and respond as test customer; inspect audit records. Test accepted, declined, asked-question, expired and revoked links. Run iPhone Safari and desktop viewport checks.

## Release sequence

1. Confirm GitHub CI and fresh-database pgTAP replay green for the same commit SHA.
2. Review security advisor findings and validate schema/grants in an isolated environment.
3. Confirm deployment preview uses the intended SHA and staging DB, not an un-migrated production schema.
4. Perform the synthetic UAT end to end using test contact details.
5. Have the owner approve public pilot release; apply migrations in a controlled production window, register each contractor and enable its gate.
6. Independently confirm live production branch/deploy SHA parity after release.

Stop and do not claim fully operational if any of these gates fail.
