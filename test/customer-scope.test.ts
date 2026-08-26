import assert from "node:assert/strict";
import test from "node:test";
import { buildCustomerScopeDraft, groupCustomerPricingLines } from "../src/features/quotes/customer-scope.ts";

test("builds customer scope from confirmed paving facts without internal cost language", () => {
  const draft = buildCustomerScopeDraft({
    serviceType: "Remove and replace paving",
    areaM2: "46.38",
    excavationDepthMm: "100",
    baseDepthMm: "50",
    beddingDepthMm: "80",
    edgingM: "5",
    baseMaterialName: "Cracker dust",
    beddingMaterialName: "Yellow sand",
    paverMaterialName: "Midland Brick Flagstone 60 Charcoal Haz",
    paverWasteBasisPoints: 500,
    operationalContext: "Access good for brick barrow.\nSupplier notes 53.00 per sqm including GST, excluding cartage.",
  });
  assert.match(draft.message, /46\.38 m²/);
  assert.match(draft.message, /100 mm/);
  assert.match(draft.message, /cracker dust/i);
  assert.match(draft.message, /yellow sand/i);
  assert.match(draft.message, /Flagstone 60 Charcoal Haz/i);
  assert.match(draft.message, /5% paver waste/i);
  assert.equal(draft.exclusions[0], "Paver supplier cartage is excluded unless added as a separate approved delivery charge.");
  assert.equal(draft.message.includes("casual Level"), false);
});

test("customer pricing groups hide labour and equipment detail while preserving total", () => {
  const groups = groupCustomerPricingLines([
    { item_name: "Flagstone", item_type: "material", line_total_cents_inc_gst: 300000 },
    { item_name: "Skilled landscaper casual loaded", item_type: "labour", line_total_cents_inc_gst: 100000 },
    { item_name: "Plate compactor", item_type: "equipment", line_total_cents_inc_gst: 20000 },
    { item_name: "3m3 skip", item_type: "disposal", line_total_cents_inc_gst: 50000 },
  ]);
  assert.deepEqual(groups.map((group) => group.title), [
    "Paving works – supply, preparation & installation",
    "Removal & waste disposal",
  ]);
  assert.equal(groups.reduce((sum, group) => sum + group.totalCentsIncGst, 0), 470000);
  assert.equal(groups.some((group) => /casual|compactor/i.test(group.title)), false);
});
