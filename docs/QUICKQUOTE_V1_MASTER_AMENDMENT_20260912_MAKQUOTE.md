# QUICKQUOTE_V1_MASTER — Amendment 02

Date: 12 September 2026
Purpose: Product rename and final V1 / V1.1 scope decision
Status: Product-owner approved

This amendment forms part of the canonical V1 product specification. It supersedes only conflicting product-name and scope statements in QUICKQUOTE_V1_MASTER Version 1.0 and the 9 September 2026 delivery amendment. All non-conflicting deterministic pricing, security, immutability, Xero, golden E2E and release-order requirements remain in force.

## 1. Product name and architecture

Replace customer-visible product naming `QuickQuote — Paving & Hardscapes` with:

- Umbrella platform: **MAKQUOTE**
- Initial production vertical: **MakQuote Paving**

MakQuote is the umbrella quoting platform. MakQuote Paving is the first production vertical. Future trade verticals may include concrete, fencing, landscaping and other trades, but are not required for MakQuote Paving V1.

Internal legacy identifiers such as repository names, database objects, migrations, function names, buckets, environment variables and stable implementation identifiers do not need to be renamed solely for branding purposes.

## 2. Product definition

MakQuote is a mobile-first trade quoting platform. MakQuote Paving is its first production vertical and is designed to reduce the time required for a paving contractor to turn site information into a professional, auditable customer quote.

The core rule remains unchanged:

> **AI interprets and visualises. AI does not invent financial calculations.**

All quoteable quantities, waste, purchasing rules, costs, rates, markup, margin, GST, deposits and totals remain deterministic and contractor-confirmed.

## 3. V1 is paving-first

The previous unresolved landscaping scope decision is closed.

MakQuote Paving V1 does not require the broader landscaping template set before release.

Move to V1.1 or later:

- Turf
- Artificial turf
- Soil
- Mulch
- Gravel
- Garden beds
- retaining-specific templates
- irrigation-specific templates
- broader landscaping-specific deterministic templates

Existing paving-related edging and haunching functionality remains V1.

## 4. Additional required V1 capability

Add the following to required V1 scope:

- MakQuote Paving customer-visible branding;
- contractor-branded customer quote outputs;
- editable customer-facing Quote Builder with protected deterministic facts and totals;
- single-page customer quote by default, with readable overflow pages only when necessary;
- Paver Makeover visualisation using contractor-confirmed selections;
- explicit contractor approval of any Makeover image before customer use;
- approved concept image stored with the exact immutable quote version when included;
- exact product, main colour, border colour, pattern, border courses and border position represented customer-facing when confirmed.

## 5. Paver Makeover — V1 boundary

V1 Makeover workflow is limited to:

1. select an existing job/site photo;
2. contractor identifies the visual area to transform;
3. reuse contractor-confirmed paving selections, including product, paver dimensions, main colour, border colour, laying pattern, border course count and border position where available;
4. generate an indicative concept image;
5. contractor reviews the result;
6. contractor explicitly chooses **Approve for quote**;
7. approved concept image is stored with the exact quote version if included.

AI visualisation must never determine or alter:

- measured m²;
- linear metres;
- border-run quantity;
- waste;
- purchase quantities;
- material rates;
- labour quantities;
- machinery quantities;
- GST;
- markup;
- margin;
- deposit;
- quote totals.

Authoritative rule:

> **AI visualises. MakQuote calculates. Contractor confirms.**

## 6. Customer Quote Builder — V1

Before immutable quote creation, the contractor may control customer-facing presentation.

Customer-facing sections may support:

- Include / exclude;
- edit wording;
- safe reordering;
- optional custom customer-facing notes.

Examples include:

- proposed-result image;
- before photo;
- project details;
- selected products;
- scope of works;
- inclusions;
- exclusions;
- assumptions;
- terms;
- optional notes.

Deterministic commercial facts must not be directly editable in the Quote Builder. This includes quantities, approved rates, purchasing calculations, waste, GST, markup, margin, deposits and quote totals. To change a protected value, the contractor must change its authoritative source input and allow deterministic code to recalculate the quote.

## 7. Contractor branding — V1

MakQuote Paving V1 supports contractor branding on customer-facing outputs, including:

- business logo;
- business name;
- ABN;
- contact information;
- business colours;
- optional tagline;
- customer web quote;
- PDF;
- JPEG;
- customer response view.

Branding settings used when a quote version is created must be preserved with that immutable version. Later changes to global business branding must not silently alter an existing or accepted quote version.

V1 does not require subscription-tier billing logic, multiple premium skin systems, custom customer domains, full internal dashboard re-skinning per business or an advanced theme builder.

## 8. Customer quote output — V1

Default customer output is a concise single-page quote when content fits legibly. It may overflow to additional pages only when required for readability.

The customer quote may include:

- contractor branding;
- quote number and immutable version;
- customer and job details;
- approved proposed-result image;
- original-site image;
- confirmed project details;
- selected products and colours;
- customer-safe scope;
- inclusions;
- exclusions / assumptions;
- subtotal ex GST where enabled;
- GST where enabled;
- total inc GST;
- deposit and balance where applicable;
- terms;
- Accept / Question / Decline customer-response actions.

Internal cost, supplier cost, gross profit, gross margin, markup and internal SKU / audit detail remain excluded from customer-facing output.

V1 delivery remains:

saved immutable quote version
→ customer-safe preview
→ immutable PDF
→ customer-safe JPEG
→ estimator download and/or device-native share.

## 9. Explicitly deferred to V1.1 or later

- QuickMeasure production rollout;
- AI-derived photo measurements used directly for pricing;
- perspective-corrected photo area estimation;
- automatic supplier scraping / live supplier feeds;
- Bunnings direct integration;
- advanced white-label skin / theme system;
- subscription and commercial plan machinery;
- custom customer quote domains;
- multi-view / advanced Makeover;
- advanced AI site interpretation beyond visual concept generation;
- broader landscaping templates;
- concrete trade vertical;
- fencing trade vertical;
- other trade verticals;
- native iOS / Android applications;
- payroll;
- complete accounting replacement;
- GPS / fleet management;
- advanced scheduling;
- warehouse inventory;
- full CRM.

## 10. Definition-of-done additions

MakQuote Paving V1 is not complete until:

- visible production branding is MAKQUOTE / MakQuote Paving;
- paving-first scope is reflected in release documentation;
- contractor-branded customer quote output works;
- customer-facing quote content can be reviewed before immutable version creation;
- protected deterministic commercial facts cannot be overwritten through customer-facing editing;
- approved Paver Makeover image can be included in the exact saved quote version;
- AI visualisation cannot change commercial measurements or calculations;
- the existing Gate 6 Xero, Gate 7 golden E2E, Gate 8 iPhone UAT and Gate 9 release requirements still pass.

## 11. Decision log additions

**12 September 2026 — Product brand:** QuickQuote — Paving & Hardscapes is renamed **MAKQUOTE**. The initial production vertical is **MakQuote Paving**.

**12 September 2026 — Release scope:** V1 is formally paving-first. Original broader landscaping templates move to V1.1 or later.

**12 September 2026 — Paver Makeover:** Contractor-approved paving visualisation is part of MakQuote Paving V1. AI-generated concepts remain visual only and cannot determine commercial quantities or financial values.

**12 September 2026 — Customer branding:** Contractor-branded customer web / PDF / JPEG quote output is V1. Advanced premium skin systems, commercial plan logic and custom customer domains remain deferred.

**12 September 2026 — Measurement:** QuickMeasure and photo-derived commercial measurement remain deferred to V1.1. V1 pricing continues to use contractor-confirmed deterministic measurements.
