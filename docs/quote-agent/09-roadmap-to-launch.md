# QuickQuote — Paving & Hardscapes roadmap to launch

## Recommended build model

Use **GPT-5.6 Sol** in ChatGPT Work or Codex for the remainder of the build.

- Use Medium reasoning for routine implementation and focused tests.
- Use High reasoning for database migrations, RLS, public acceptance, security reviews and release decisions.
- Use Extra High only for a difficult defect or final architecture review.
- Keep the work in this project so the repository, Supabase decisions and test history remain together.

Official OpenAI model guidance describes GPT-5.6 Sol as the strongest model for complex coding, computer use and research. It recommends starting with the default reasoning effort and increasing it when a task needs deeper planning or checking: https://learn.chatgpt.com/docs/models

## Finish line

The first production release is a phone-friendly web application for paving and landscaping businesses. It will provide:

- secure business login and multi-business isolation;
- business profile and pricing settings;
- versioned material, labour, equipment and disposal rates;
- customer and job records;
- a deterministic quote builder;
- branded PDF quotes;
- email delivery and a secure customer acceptance link;
- quote statuses and an owner dashboard;
- optional AI assistance for interpreting text, voice and photos;
- auditable supplier price updates that require human approval;
- security, backups, monitoring and a tested production deployment.

Telegram is not part of this release.

## Non-negotiable rules

1. AI may interpret information but never calculate prices, quantities, markup, GST, deposits or totals.
2. A contractor must confirm every quantity before calculation.
3. All money is calculated in integer cents by the deterministic pricing engine.
4. Every quote line references an approved immutable price-book version.
5. Accepted quote versions never change.
6. The Supabase service-role key is server-only and never enters browser code.
7. Every tenant-owned table uses tested RLS and tenant-safe foreign keys.
8. Supplier updates create proposed versions and never overwrite approved rates automatically.
9. One stage is completed and tested before the next major stage starts.

## Current position

Stages 1 through 7 are complete:

- repository and account foundation;
- multi-business PostgreSQL schema and forced RLS;
- tenant security contract;
- business profiles and pricing settings;
- versioned price book;
- deterministic pricing engine and immutable calculation snapshots;
- customer, job and quote domain;
- Perth Paving and Landscapes demo business;
- 18 sourced WA price-book items;
- one backend-only manual demo quote with a verified immutable snapshot.

## Stage 8: product and workflow lock

**Status:** Complete, tested and approved by Norm on 24 August 2026. Online customer acceptance is enabled for V1. See [the product and workflow lock](10-stage-8-product-workflow-lock.md), [the release checklist](11-v1-release-acceptance-checklist.md), [the clickable 375-pixel wireframes](stage-8/mobile-wireframes.html) and [the wireframe review board](stage-8/mobile-wireframe-board.svg).

### Build

- Confirm the release is a mobile web app with no Telegram dependency.
- Define the exact owner workflow: login, customer, job, quote, preview, send, accept and follow up.
- Define the customer acceptance workflow.
- Decide the business-facing product name and basic brand assets.
- Create low-fidelity phone wireframes before visual styling.
- Write the release acceptance checklist.

### Test gate

- Every screen maps to a real workflow action.
- No workflow depends on unfinished integrations.
- The quote can be completed from a 375-pixel-wide phone screen.

### Norm's decisions

- Product name.
- Logo or temporary text logo.
- Whether customers accept online in the first release.

## Stage 9: authentication and business access

**Status:** Approved by Norm on 24 August 2026. See [the Stage 9 authentication and business-access runbook](12-stage-9-auth-business-access.md).

### Build

- Add Supabase Auth with email one-time-code or magic-link login.
- Add protected application routes and session handling.
- Load the signed-in user's active business memberships.
- Add a business selector for users who belong to multiple businesses.
- Keep all privileged server actions behind a verified user session.

### Test gate

- Signed-out users cannot access business data.
- An owner can access their business.
- A member cannot see another business by changing a URL or request body.
- Expired sessions return to login cleanly.

## Stage 10: authenticated application API

**Status:** Built, migrated and tested on the Stage 10 branch; awaiting Norm's approval gate. See [the Stage 10 authenticated application API runbook](13-stage-10-authenticated-application-api.md).

### Build

- Add channel-neutral RPCs for customer, job and quote management.
- Validate `auth.uid()` and business role inside every write boundary.
- Keep deterministic quote validation in PostgreSQL.
- Add idempotency keys to prevent duplicate submissions.
- Return bounded, user-safe errors while preserving server diagnostics.

### Test gate

- Owner, admin and estimator permissions match the security contract.
- Cross-tenant writes fail.
- Duplicate button taps do not create duplicate quotes.
- A tampered calculation or price-book version is rejected atomically.

## Stage 11: mobile application shell

### Build

- Add React, TypeScript and Vite using the existing Netlify project.
- Build phone-first navigation for Dashboard, Customers, Jobs, Quotes, Price Book and Settings.
- Add loading, empty, error and offline-retry states.
- Use accessible controls and a restrained trade-focused visual system.

### Test gate

- Verify 375x667, 390x844 and desktop layouts.
- No clipped controls, horizontal scrolling or inaccessible tap targets.
- Keyboard and screen-reader labels work for core forms.

## Stage 12: business settings and price-book manager

### Build

- Let owners edit business profile, GST, markup, payment terms and quote validity.
- List price-book categories and active/inactive items.
- Add and revise materials, labour, equipment, disposal and fees.
- Show current cost, calculated sell rate, waste and version history.
- Require confirmation before activating a revised rate.

### Test gate

- Updating an item creates a new immutable version.
- Historical quotes continue referencing the old version.
- GST and markup changes affect only future calculations.

## Stage 13: customers and jobs

### Build

- Add customer creation, search and editing.
- Add job address, description, site notes and status.
- Add optional photos and files in a private Supabase Storage bucket.
- Record audit events for material changes.

### Test gate

- Customer and job data remains tenant isolated.
- Private files require signed access.
- Duplicate customer warnings do not block legitimate records.

## Stage 14: deterministic quote builder

### Build

- Search and select approved price-book items.
- Enter explicit quantities and units.
- Display waste, cost basis, markup, GST and totals transparently.
- Add assumptions, exclusions, confirmation items and internal notes.
- Require a final `Confirm and Calculate` action.
- Save each revision as a new immutable quote version.

### Test gate

- Browser totals match `pricing-v1` exactly.
- Refreshing or reopening a draft produces the same input hash and totals.
- Tampered rates, quantities or versions are rejected by PostgreSQL.
- Accepted quotes cannot receive a hidden revision.

## Stage 15: branded quote document

### Build

- Generate the PDF server-side from the saved quote version.
- Include business details, customer, job, itemised scope, assumptions, exclusions, GST, total, validity and payment terms.
- Store PDFs privately with a checksum and quote-version reference.
- Create a phone-friendly HTML preview before download.

### Test gate

- PDF totals match the immutable snapshot exactly.
- Long descriptions paginate without overlap or clipping.
- Regenerating the same version does not change commercial content.

## Stage 16: email delivery and customer acceptance

### Build

- Select and configure a transactional email provider.
- Send the exact saved quote version, not a recalculated copy.
- Create a random, expiring acceptance token stored only as a hash.
- Show the customer the quote version before acceptance.
- Record name, email, timestamp, method and accepted version.
- Notify the business when a quote is viewed or accepted.

### Test gate

- Tokens cannot expose another quote or business.
- Expired, reused and malformed tokens fail safely.
- Acceptance locks the selected version permanently.
- Email retries do not create new quote versions.

## Stage 17: optional AI-assisted web intake

### Build

- Add text, voice and photo upload inside the web app.
- Transcribe voice and extract proposed customer, job and scope details.
- Match language to approved price-book items.
- Present suggestions for contractor review.
- Never let AI-derived photo measurements become quote quantities.
- Log the model, prompt version and accepted or rejected suggestions.

### Test gate

- No AI response can write totals or bypass confirmation.
- Prompt-injection text inside uploads cannot access secrets or other businesses.
- Low-confidence matches require manual selection.
- The full quote still works when AI is unavailable.

## Stage 18: supplier price-update workflow

### Build

- Import supplier CSV or spreadsheet price lists.
- Store supplier, source URL or file, source date, GST basis and unit conversion.
- Compare proposed costs with current approved versions.
- Flag large changes for review.
- Let the owner approve selected updates into new versions.

### Test gate

- No imported or scraped rate becomes active without approval.
- Unit and GST conversions are visible and reproducible.
- Existing and accepted quotes remain unchanged.

## Stage 19: accounting integration

### Build

- Add Xero OAuth only after the core quote workflow is stable.
- Map businesses, contacts, tax rates and accepted quotes.
- Start with contact sync and draft invoices.
- Store external IDs and idempotency keys.
- Make sync failures visible and retryable.

### Test gate

- Repeated sync does not duplicate contacts or invoices.
- Tenant credentials and records cannot cross businesses.
- The local quote remains authoritative if Xero is unavailable.

## Stage 20: security and operational readiness

### Build

- Run Supabase security and performance advisors.
- Review every RLS policy, function grant and security-definer function.
- Add rate limiting, request-size limits and structured logs.
- Configure backups, recovery instructions and secret rotation.
- Add privacy, terms, support and data-deletion procedures for legal review.
- Create separate preview and production deployment settings.

### Test gate

- Complete tenant-isolation and authorization tests.
- Restore a backup into a non-production environment.
- Rotate a test secret without downtime.
- Confirm no server secret is present in frontend bundles or logs.

## Stage 21: pilot

### Build

- Run Perth Paving and Landscapes as the first business.
- Enter five realistic customers and jobs without personal production data.
- Produce, email and accept at least ten test quotes.
- Compare every result with manual calculations and supplier invoices.
- Record every confusing step or missing field.

### Test gate

- Zero unexplained pricing differences.
- Zero cross-tenant exposure.
- Owner can create and send a quote from a phone without assistance.
- Failed actions provide a clear recovery path.

## Stage 22: production launch

### Build

- Replace demo rates with business-approved live rates.
- Confirm business identity, contact information and reviewed terms.
- Complete a production smoke test.
- Enable monitoring and a rollback plan.
- Onboard the first real business gradually.

### Launch gate

- Business owner signs off the pricing settings and price book.
- Security, backup and acceptance tests pass.
- The first live quote is reviewed before sending.
- Production is monitored closely for the first week.

## Expected delivery order

The quickest useful release is Stages 8 through 16. With focused approvals, this is roughly 8 to 12 build days. AI intake, supplier updates, Xero, security hardening and pilot work add roughly another 8 to 13 focused days. Account approvals, legal review and real-user feedback can extend the calendar.

## How to continue each stage

Use one short instruction in this project:

`Proceed with Stage 8 only. Build it, test it and stop at the approval gate.`

After reviewing the result, approve the next stage. Do not ask a new model or chat to rebuild the architecture from scratch.
