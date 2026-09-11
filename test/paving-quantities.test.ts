import test from "node:test";
import assert from "node:assert/strict";
import { calculatePavingQuantities, calculateQuantityWithWasteBasisPoints, type PavingQuantityInput } from "../lib/quantities/paving.ts";
import { calculateQuote } from "../lib/pricing.ts";
import { inferExplicitWastePercent, inferPaverSupplyMethod, materialRequirementReady, percentToBasisPoints, shouldPriceMaterial } from "../src/features/quotes/materials.ts";

function pavingInput(overrides: Partial<PavingQuantityInput> = {}): PavingQuantityInput {
  return {
    areaM2: "65",
    excavationDepthMm: "150",
    baseDepthMm: "100",
    beddingDepthMm: "30",
    edgingM: "14",
    factors: {
      roadbaseCompactionFactorBasisPoints: 12_000,
      roadbaseLooseDensityTonnesPerM3: "1.8",
      beddingCompactionFactorBasisPoints: 11_000,
    },
    ...overrides,
  };
}

test("derives the 65 m2 driveway quantities from depths and explicit physical factors", () => {
  const result = calculatePavingQuantities(pavingInput());

  assert.deepEqual(result, {
    pavingAreaM2: "65",
    excavationAreaM2: "65",
    excavationVolumeM3: "9.75",
    compactedBaseVolumeM3: "6.5",
    roadbaseOrderVolumeM3: "7.8",
    roadbaseTonnes: "14.04",
    compactedBeddingVolumeM3: "1.95",
    beddingSandOrderVolumeM3: "2.145",
    edgingM: "14",
  });
});

test("does not apply price-book waste to measured paving area or edging", () => {
  const result = calculatePavingQuantities(pavingInput({ areaM2: "65.00000", edgingM: "14.00000" }));

  assert.equal(result.pavingAreaM2, "65");
  assert.equal(result.edgingM, "14");
});

test("uses the separate confirmed excavation area for the 38.42/18/25 m² regression", () => {
  const result = calculatePavingQuantities(pavingInput({
    areaM2: "38.42",
    excavationAreaM2: "25",
    excavationDepthMm: "50",
    baseDepthMm: "0",
    beddingDepthMm: "0",
    edgingM: "0",
  }));

  assert.equal(result.pavingAreaM2, "38.42");
  assert.equal(result.excavationAreaM2, "25");
  assert.equal(result.excavationVolumeM3, "1.25");
});

test("accepts an explicit zero excavation area as not required", () => {
  const result = calculatePavingQuantities(pavingInput({
    areaM2: "13.41",
    excavationAreaM2: "0",
    excavationDepthMm: "0",
    baseDepthMm: "0",
    beddingDepthMm: "40",
    edgingM: "4",
    factors: {
      roadbaseCompactionFactorBasisPoints: 10_000,
      roadbaseLooseDensityTonnesPerM3: "1",
      beddingCompactionFactorBasisPoints: 11_000,
    },
  }));

  assert.equal(result.excavationAreaM2, "0");
  assert.equal(result.excavationVolumeM3, "0");
  assert.equal(result.beddingSandOrderVolumeM3, "0.59004");
});

test("price-book waste is applied exactly once after the quantity engine", () => {
  const quantities = calculatePavingQuantities(pavingInput());
  const priced = calculateQuote({
    businessId: "business-1",
    currencyCode: "AUD",
    gstRegistered: false,
    gstRateBasisPoints: 1000,
    defaultMarkupBasisPoints: 3000,
    lines: [{
      lineId: "pavers",
      itemCode: "PAV-001",
      itemName: "Concrete paver",
      itemType: "material",
      unitCode: "m2",
      quantity: quantities.pavingAreaM2,
      pricingMode: "cost_plus",
      unitCostCentsExGst: 3200,
      unitSellCentsExGst: null,
      wasteBasisPoints: 1000,
      gstApplicable: true,
      source: { kind: "price_book_item_version", itemId: "item-1", version: 2 },
    }],
  });

  assert.equal(priced.lines[0].quantity, "65");
  assert.equal(priced.lines[0].lineCostCentsExGst, 228_800); // 65 x 1.10 x $32.00
});

test("uses round-half-up for derived quantities and emits canonical max-5dp strings", () => {
  const result = calculatePavingQuantities(pavingInput({
    areaM2: "1.235",
    excavationDepthMm: "1",
    baseDepthMm: "0",
    beddingDepthMm: "0",
    edgingM: "0",
    factors: {
      roadbaseCompactionFactorBasisPoints: 10_000,
      roadbaseLooseDensityTonnesPerM3: "1",
      beddingCompactionFactorBasisPoints: 10_000,
    },
  }));

  assert.equal(result.excavationVolumeM3, "0.00124");
  assert.equal(result.compactedBaseVolumeM3, "0");
  assert.equal(result.edgingM, "0");
});

test("physical factors are configurable and not hardcoded by paving template", () => {
  const baseline = calculatePavingQuantities(pavingInput({
    factors: {
      roadbaseCompactionFactorBasisPoints: 10_000,
      roadbaseLooseDensityTonnesPerM3: "1.8",
      beddingCompactionFactorBasisPoints: 10_000,
    },
  }));
  const uplifted = calculatePavingQuantities(pavingInput({
    factors: {
      roadbaseCompactionFactorBasisPoints: 12_500,
      roadbaseLooseDensityTonnesPerM3: "2",
      beddingCompactionFactorBasisPoints: 12_000,
    },
  }));

  assert.equal(baseline.roadbaseOrderVolumeM3, "6.5");
  assert.equal(baseline.roadbaseTonnes, "11.7");
  assert.equal(uplifted.roadbaseOrderVolumeM3, "8.125");
  assert.equal(uplifted.roadbaseTonnes, "16.25");
  assert.equal(baseline.beddingSandOrderVolumeM3, "1.95");
  assert.equal(uplifted.beddingSandOrderVolumeM3, "2.34");
});

test("rejects more than five decimal places so client quantities match the database contract", () => {
  assert.throws(
    () => calculatePavingQuantities(pavingInput({ areaM2: "65.000001" })),
    /at most five decimal places/
  );
  assert.throws(
    () => calculatePavingQuantities(pavingInput({ factors: {
      roadbaseCompactionFactorBasisPoints: 12_000,
      roadbaseLooseDensityTonnesPerM3: "1.800001",
      beddingCompactionFactorBasisPoints: 11_000,
    } })),
    /at most five decimal places/
  );
});

test("rejects invalid compaction factors instead of silently inventing defaults", () => {
  assert.throws(
    () => calculatePavingQuantities(pavingInput({ factors: {
      roadbaseCompactionFactorBasisPoints: 9_999,
      roadbaseLooseDensityTonnesPerM3: "1.8",
      beddingCompactionFactorBasisPoints: 11_000,
    } })),
    /roadbaseCompactionFactorBasisPoints/
  );
});

test("returns a frozen result so downstream code cannot mutate calculated quantities", () => {
  const result = calculatePavingQuantities(pavingInput());
  assert.equal(Object.isFrozen(result), true);
});

test("customer-supplied pavers can resolve a required material without creating a priced material line", () => {
  assert.equal(materialRequirementReady({ required: true, supplyMethod: "customer", itemId: "" }), true);
  assert.equal(shouldPriceMaterial("customer"), false);
  assert.equal(materialRequirementReady({ required: true, supplyMethod: "business", itemId: "" }), false);
  assert.equal(materialRequirementReady({ required: true, supplyMethod: "business", itemId: "price-book-item" }), true);
  assert.equal(shouldPriceMaterial("business"), true);
});

test("included and explicitly excluded material requirements do not force a fake price-book selection", () => {
  assert.equal(materialRequirementReady({ required: true, supplyMethod: "included", itemId: "" }), true);
  assert.equal(materialRequirementReady({ required: true, supplyMethod: "not_required", itemId: "" }), true);
});

test("confirmed customer-supplied waste is calculated deterministically and separately from price-book waste", () => {
  const wasteBasisPoints = percentToBasisPoints("7");
  assert.equal(wasteBasisPoints, 700);
  assert.equal(calculateQuantityWithWasteBasisPoints("68", wasteBasisPoints), "72.76");
});

test("AI intake inference only marks pavers customer supplied when the user explicitly says so", () => {
  const text = "The customer is supplying the 600 x 400 x 40 mm pavers. Allow 7% waste so the customer can confirm quantity.";
  assert.equal(inferPaverSupplyMethod(text), "customer");
  assert.equal(inferExplicitWastePercent(text), "7");
  assert.equal(inferPaverSupplyMethod("Lay 68 square metres of paving"), null);
  assert.equal(inferExplicitWastePercent("Use normal waste"), null);
});
