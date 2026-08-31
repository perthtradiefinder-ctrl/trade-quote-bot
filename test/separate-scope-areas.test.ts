import assert from "node:assert/strict";
import test from "node:test";
import { applyPavingIntakeFacts } from "../lib/intake-paving-facts.ts";
import { sanitizePhotoNumericNotes } from "../lib/intake-photo-safety.ts";
import { calculatePavingQuantities } from "../lib/quantities/paving.ts";
import { buildCustomerScopeDraft } from "../src/features/quotes/customer-scope.ts";

const exactCase = `Paving area: 38.42 m²
Removal:
Remove 18 sqm of existing pavers
Remove 50mm of soil from 25 sqm`;

test("preserves the exact 38.42/18/25 m² scope from extraction through review", () => {
  const sanitized = sanitizePhotoNumericNotes({
    serviceType: "Remove and replace paving",
    areaM2: 38.42,
    excavationDepthMm: 18,
    demolitionNotes: "Remove 18 sqm of existing pavers and remove 50mm of soil from 25 sqm.",
    otherNotes: [],
    requiresConfirmation: ["excavationDepthMm", "demolitionNotes"],
  }, exactCase);
  const intake = applyPavingIntakeFacts(sanitized, exactCase);

  assert.equal(intake.areaM2, 38.42);
  assert.equal(intake.existingPaversRemovalAreaM2, 18);
  assert.equal(intake.excavationAreaM2, 25);
  assert.equal(intake.excavationDepthMm, 50);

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

