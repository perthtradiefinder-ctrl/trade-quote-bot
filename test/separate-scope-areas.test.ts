import assert from "node:assert/strict";
import test from "node:test";
import { applyPavingIntakeFacts } from "../lib/intake-paving-facts.ts";
import { sanitizePhotoNumericNotes } from "../lib/intake-photo-safety.ts";
import { calculatePavingQuantities } from "../lib/quantities/paving.ts";
import { buildCustomerScopeDraft } from "../src/features/quotes/customer-scope.ts";

const exactCase = `1.5 metre wide access down the side of the house and through the garage to the backyard.
New paving area is 38.42 sqm.
Remove existing pavers from 18 sqm only.
Remove 50 mm of soil from 25 msq only.`;

const complexCase = `Access:
Side access is 1.1 metres wide through a gate. Approximately 22 metres from the driveway to the rear work area. No bobcat access, wheelbarrow only.

Paving areas:
Area 1: 8.0 x 2.4 m
Area 2: 6.5 x 2.0 m
Area 3: 5.2 x 1.5 m
Area 4: 4.0 x 2.5 m

Removal:
Lift and remove existing pavers from 22 sqm only.
Existing paving does not cover the whole new paving area.

Excavation:
Remove 70 mm of soil from 31 msq only.
Do not apply excavation to the whole paving area.

Base and bedding:
Install 75 mm compacted roadbase.
Install 25 mm brickies sand bedding.

Edging:
Allow 16.4 metres of concrete edge restraint / haunching.`;

test("preserves the exact live 38.42/18/25 sqm-msq wording from extraction through review", () => {
  const sanitized = sanitizePhotoNumericNotes({
    serviceType: "Remove and replace paving",
    areaM2: 38.42,
    excavationDepthMm: 18,
    demolitionNotes: "Remove existing pavers from 18 sqm; remove 50 mm of soil from 25 msq.",
    otherNotes: [],
    requiresConfirmation: ["excavationAreaM2", "excavationDepthMm", "existingPaversRemovalAreaM2", "demolitionNotes"],
  }, exactCase);
  const intake = applyPavingIntakeFacts(sanitized, exactCase);

  assert.equal(intake.areaM2, 38.42);
  assert.equal(intake.existingPaversRemovalAreaM2, 18);
  assert.equal(intake.excavationAreaM2, 25);
  assert.equal(intake.excavationDepthMm, 50);
  assert.deepEqual(intake.requiresConfirmation, []);

  const quantities = calculatePavingQuantities({
    areaM2: String(intake.areaM2),
    excavationAreaM2: String(intake.excavationAreaM2),
    excavationDepthMm: String(intake.excavationDepthMm),
    baseDepthMm: "0",
    beddingDepthMm: "0",
    edgingM: "0",
    factors: {
      roadbaseCompactionFactorBasisPoints: 10_000,
      roadbaseLooseDensityTonnesPerM3: "1",
      beddingCompactionFactorBasisPoints: 10_000,
    },
  });
  assert.equal(quantities.excavationVolumeM3, "1.25");

  const review = buildCustomerScopeDraft({
    serviceType: String(intake.serviceType),
    areaM2: quantities.pavingAreaM2,
    existingPaversRemovalAreaM2: String(intake.existingPaversRemovalAreaM2),
    excavationAreaM2: quantities.excavationAreaM2,
    excavationDepthMm: String(intake.excavationDepthMm),
    baseDepthMm: "0",
    beddingDepthMm: "0",
    edgingM: "0",
    baseMaterialName: "Base material",
    beddingMaterialName: "Bedding material",
    paverMaterialName: "Flagstone 60 Charcoal",
    paverWasteBasisPoints: 500,
    operationalContext: exactCase,
  });

  assert.match(review.message, /18 m²/);
  assert.match(review.message, /25 m² to 50 mm/);
  assert.match(review.message, /38\.42 m²/);
});

test("preserves the complex 50/22/31 sqm-msq scope used in live UAT", () => {
  const sanitized = sanitizePhotoNumericNotes({
    serviceType: "Remove and replace paving",
    areaM2: 50,
    excavationDepthMm: 70,
    demolitionNotes: "Lift and remove existing pavers from 22 sqm only.",
    otherNotes: [],
    requiresConfirmation: ["excavationAreaM2", "excavationDepthMm", "existingPaversRemovalAreaM2", "demolitionNotes"],
  }, complexCase);
  const intake = applyPavingIntakeFacts(sanitized, complexCase);

  assert.equal(intake.areaM2, 50);
  assert.equal(intake.existingPaversRemovalAreaM2, 22);
  assert.equal(intake.excavationAreaM2, 31);
  assert.equal(intake.excavationDepthMm, 70);
  assert.deepEqual(intake.requiresConfirmation, []);

  const quantities = calculatePavingQuantities({
    areaM2: "50",
    excavationAreaM2: String(intake.excavationAreaM2),
    excavationDepthMm: String(intake.excavationDepthMm),
    baseDepthMm: "75",
    beddingDepthMm: "25",
    edgingM: "16.4",
    factors: {
      roadbaseCompactionFactorBasisPoints: 10_000,
      roadbaseLooseDensityTonnesPerM3: "1",
      beddingCompactionFactorBasisPoints: 10_000,
    },
  });

  assert.equal(quantities.pavingAreaM2, "50");
  assert.equal(quantities.excavationAreaM2, "31");
  assert.equal(quantities.excavationVolumeM3, "2.17");
});
