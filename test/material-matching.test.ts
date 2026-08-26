import assert from "node:assert/strict";
import test from "node:test";
import {
  extractSupplierPriceReference,
  findApprovedMaterialMatch,
  formatMaterialQuantity,
  formatSupplierPriceReference,
  inferPaverMaterialName,
} from "../src/features/quotes/material-matching.ts";
import type { PriceBookItem } from "../src/lib/types.ts";

function item(id: string, name: string, unitCode: string, code = id): PriceBookItem {
  return {
    id,
    current_version: 1,
    item_code: code,
    item_name: name,
    description: null,
    item_type: "material",
    unit_code: unitCode,
    unit_cost_cents_ex_gst: 1000,
    unit_sell_cents_ex_gst: null,
    gst_applicable: true,
    default_waste_basis_points: 0,
    supplier_name: null,
    is_active: true,
  };
}

test("auto-matches cracker dust to approved Crackerdust item", () => {
  const items = [
    item("roadbase", "Blue metal roadbase", "tonne"),
    item("dust", "Crackerdust", "tonne"),
  ];
  const match = findApprovedMaterialMatch(items, "Cracker dust", "base");
  assert.equal(match.itemId, "dust");
  assert.equal(match.confidence, "exact");
});

test("does not silently substitute brickies sand for explicitly stated yellow sand", () => {
  const items = [item("brickies", "Brickies sand for paving bedding", "m3")];
  const match = findApprovedMaterialMatch(items, "Yellow sand", "bedding");
  assert.equal(match.itemId, null);
  assert.equal(match.confidence, "none");
  assert.equal(match.closestName, "Brickies sand for paving bedding");
});

test("extracts the actual Flagstone product from a semicolon product line", () => {
  const target = inferPaverMaterialName("Flagstone Classic; Flagstone 60 Charcoal Haz pavers.\nBase: 50mm cracker dust.");
  assert.equal(target, "Flagstone 60 Charcoal Haz");
});

test("recovers a named paver product even when the word pavers is missing", () => {
  const target = inferPaverMaterialName("Flagstone Classic; Flagstone 60 Charcoal Haz\nSupplier notes 53.00 per sqm including GST.");
  assert.equal(target, "Flagstone 60 Charcoal Haz");
});

test("does not invent an approved paver match when Flagstone is absent", () => {
  const items = [
    item("atlas1", "Atlas Nuovo Pave 190x190x60mm", "m2"),
    item("atlas2", "Atlas Easi Pave 230x115x60mm", "m2"),
  ];
  const target = inferPaverMaterialName("Flagstone Classic; Flagstone 60 Charcoal Haz pavers.\nBase: 50mm cracker dust.");
  const match = findApprovedMaterialMatch(items, target, "paver");
  assert.equal(match.itemId, null);
});

test("captures estimator-supplied reference pricing without approving it", () => {
  const reference = extractSupplierPriceReference("Supplier notes 53.00 per sqm including GST, excluding cartage; pack price 393.13.");
  assert.deepEqual(reference, {
    perSquareMetreIncGst: 53,
    perPackIncGst: 393.13,
    cartageExcluded: true,
  });
  assert.equal(formatSupplierPriceReference(reference), "$53.00/m² inc GST · $393.13/pack inc GST · cartage excluded");
});

test("rounds display quantities while preserving calculation values elsewhere", () => {
  assert.equal(formatMaterialQuantity("5.00904"), "5.01");
  assert.equal(formatMaterialQuantity("4.08144"), "4.08");
  assert.equal(formatMaterialQuantity("46.38"), "46.38");
  assert.equal(formatMaterialQuantity("5"), "5");
});
