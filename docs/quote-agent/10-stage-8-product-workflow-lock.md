# Stage 8 product and workflow lock

## Stage result

Stage 8 defines the launch product and its two complete human workflows. It adds no authentication, public token, email provider, React shell or pricing change. Those remain in their scheduled stages.

The release is a **mobile web application** that must work at 375 CSS pixels wide. Telegram is not a release channel, navigation item, fallback or dependency. The existing Telegram function is legacy code only and must not be connected to the new web workflow.

Status: **built and tested; brand approved; awaiting Norm's online-acceptance decision**.

## Brand decision

Norm approved the following business-facing brand copy on 24 August 2026. The visual treatment remains deliberately temporary until final UI work.

| Decision | Recommended release choice | Reason |
| --- | --- | --- |
| Business-facing name | **QuickQuote — Paving & Hardscapes** | Short, memorable and focused on the first target market. |
| Brand asset | Temporary text logo: **QUICKQUOTE**, descriptor **Paving & Hardscapes** | It locks the approved copy without pulling final visual design forward. |
| Tagline | **Professional quotes built on site.** | It states the practical benefit in plain language. |

One Stage 8 decision remains pending:

| Decision | Recommended release choice | Reason |
| --- | --- | --- |
| Customer acceptance | **Online acceptance enabled in V1** | It completes the promised send-to-accept flow and records immutable evidence. |

The working mark is intentionally neutral and low fidelity. Brand colours, typography, iconography and a final logo are deferred to final UI work.

## Release boundary

The quickest useful release contains the core capabilities from Stages 9 through 16:

- secure authentication and business access;
- customer and job records;
- approved versioned price-book selection;
- deterministic pricing and immutable quote versions;
- internal review and customer preview;
- delivery of the exact saved version;
- secure customer response and acceptance evidence;
- quote activity and follow-up.

The core workflow must still work when AI, voice, photo interpretation, supplier updates and Xero are unavailable. Telegram, native mobile apps, payroll, full accounting, fleet tracking, advanced scheduling, warehouse inventory and a full CRM are outside V1.

## Owner workflow

The owner happy path is fixed in this order. Back navigation may correct an unsaved step. Editing a calculated version creates a new draft version; it never changes a saved version in place.

| Step | Screen | Owner action | System result | Recovery |
| ---: | --- | --- | --- | --- |
| 1 | Sign in | Enter email and request a secure sign-in link | A verified session opens the active business | Expired links return to sign in without exposing business data |
| 2 | Dashboard | Tap **New quote** | Customer selection opens | Existing work remains available from Quotes or activity |
| 3 | Choose customer | Search or tap **Add customer** | Existing customer is selected or a blank record opens | A duplicate warning permits a deliberate new record |
| 4 | Customer details | Confirm name, email and phone, then save | Tenant-scoped customer record is saved and audited | Invalid required fields stay on screen with a specific error |
| 5 | Job details | Confirm address, service and site notes | Job is linked to the customer | The owner can save a draft and resume later |
| 6 | Scope | Choose the paving or landscaping service and confirm measurements | Explicit contractor-confirmed scope is ready for items | Missing price-critical information blocks Continue and identifies the field |
| 7 | Items & quantities | Select approved price-book versions and enter quantities | Only approved immutable versions enter the calculation request | Inactive or superseded selections must be reselected visibly |
| 8 | Confirm inputs | Review every quantity and tap **Confirm & Calculate** | `pricing-v1` calculates integer-cent totals and saves an immutable draft version | Validation fails atomically; no partial quote version is saved |
| 9 | Internal review | Review cost, sell, markup, GST and profit | Owner sees the complete commercial result | **Edit inputs** creates a new draft version after recalculation |
| 10 | Customer preview | Review scope, assumptions, exclusions, terms and customer total | The exact saved customer-facing version is shown without internal cost or profit | Owner returns to a new revision; the preview itself is never edited |
| 11 | Send quote | Confirm recipient and tap **Send exact version** | The same saved version is delivered and the quote becomes `sent` | A retry reuses the same version and idempotency key |
| 12 | Quote activity | Review delivery, view, question, decline or acceptance events | Owner can follow up without changing the commercial document | Failed delivery gives a clear retry; accepted versions remain locked |

### Owner rules

- No price or total appears until the contractor has confirmed explicit quantities.
- The browser may display totals returned by the trusted pricing engine; it must not become a second calculator.
- Internal cost and profit are never included in the customer preview or customer document.
- Sending, retrying or following up never recalculates a quote.
- An accepted quote cannot receive a revision. A commercial change starts a variation or a new quote.
- `viewed`, `question_received`, `email_delivery_failed` and `follow_up_sent` are audit activity, not new quote statuses.
- `expired` is derived from validity, not stored as a competing quote status.

## Customer response workflow

The recommended V1 customer flow does not require a customer account.

1. The customer opens a random, expiring link from the quote email.
2. The server validates only the token hash and resolves exactly one business, quote and immutable version.
3. The page displays the business identity, customer, job, version, scope, assumptions, exclusions, GST, total, validity and payment terms before any response control.
4. A view audit event is recorded without changing the quote status.
5. The customer chooses **Accept quote**, **Decline quote** or **Ask a question**.
6. Accept requires the accepting person's name and email plus an explicit confirmation that the displayed version is being accepted.
7. The server records the method, timestamp and exact version, then locks that version permanently and updates the existing quote and job lifecycle.
8. Decline may include a reason and changes the quote to `declined` without deleting its versions.
9. A question records an audit event and notifies the business; the quote remains `sent`.
10. The receipt screen confirms the response and offers the exact quote document for download.

Expired, malformed or already-consumed acceptance tokens fail safely. They never reveal whether another quote or business exists. A customer can request a fresh link from the business. Email retries and fresh links continue to reference the same saved version.

No drawn signature, payment collection, customer login, Xero action or AI decision is required for acceptance in V1.

## Screen-to-action lock

The machine-readable source is [`stage-8/product-workflow.json`](stage-8/product-workflow.json). The low-fidelity clickable phone prototype is [`stage-8/mobile-wireframes.html`](stage-8/mobile-wireframes.html). Four commercial checkpoints are also shown together on the exact-width [`stage-8/mobile-wireframe-board.svg`](stage-8/mobile-wireframe-board.svg) for visual review.

Every wireframe has at least one real workflow action. The owner create-and-send path, the customer accept path, the question/decline path and owner follow-up path are declared explicitly in the workflow file and verified automatically.

## Low-fidelity wireframe rules

- Target width: 375 CSS pixels; content must also shrink below the frame without horizontal scrolling.
- One clear primary action per step, with secondary actions only when the workflow requires them.
- Minimum control height: 44 CSS pixels.
- Grayscale only; no final colours, font, logo, imagery or decorative dashboard work.
- Customer-facing and internal financial information are visibly separated.
- The prototype contains representative values only. It performs no pricing and stores no data.

## Test gate

Run:

```bash
npm run test:product-workflow
```

The verifier checks:

- mobile-web release and 375-pixel contract;
- no Telegram dependency;
- all three Norm decisions are explicit and still pending approval;
- every screen has a real action and every action belongs to a declared screen;
- all next-screen links resolve;
- owner, acceptance, question/decline and follow-up paths are complete;
- no required screen depends on AI, voice, photo interpretation, supplier updates or Xero;
- the wireframe contains every declared screen and action;
- the temporary text-logo asset and release checklist exist;
- the 44-pixel control and overflow protections are present.

## Approval gate

The QuickQuote name, Paving & Hardscapes descriptor, temporary text logo and **Professional quotes built on site.** tagline are locked.

Stage 9 must not start until Norm approves or rejects **online customer acceptance in V1**.

Approval completes Stage 8. It does not authorize Stage 9 unless Norm separately says to proceed.
