import assert from "node:assert/strict";
import test from "node:test";
import { extractSupplierPriceReference, findApprovedMaterialMatch, formatMaterialQuantity, formatSupplierPriceReference, inferPaverMaterialName } from "../src/features/quotes/material-matching.ts";
import type { PriceBookItem } from "../src/lib/types.ts";

function item(id: string, name: string, unitCode: string, code = id): PriceBookItem {
  return { id, current_version: 1, item_code: code, item_name: name, description: null, item_type: "material", unit_code: unitCode, unit_cost_cents_ex_gst: 1000, unit_sell_cents_ex_gst: null, gst_applicable: true, default_waste_basis_points: 0, supplier_name: null, is_active: true };
}

test("auto-matches cracker dust to approved Crackerdust item", () => {
  const match = findApprovedMaterialMatch([item("roadbase", "Blue metal roadbase", "tonne"), item("dust", "Crackerdust", "tonne")], "Cracker dust", "base");
  assert.equal(match.itemId, "dust"); assert.equal(match.confidence, "exact");
});

test("does not silently substitute brickies sand for explicitly stated yellow sand", () => {
  const match = findApprovedMaterialMatch([item("brickies", "Brickies sand for paving bedding", "m3")], "Yellow sand", "bedding");
  assert.equal(match.itemId, null); assert.equal(match.confidence, "none"); assert.equal(match.closestName, "Brickies sand for paving bedding");
});

test("uses the sole approved paving-bedding item when the intake only reaches the generic bedding slot", () => {
  const match = findApprovedMaterialMatch([item("brickies", "Brickies sand for paving bedding", "m3")], "Bedding material", "bedding");
  assert.equal(match.itemId, "brickies");
  assert.equal(match.confidence, "strong");
  assert.equal(match.target, "Bedding material");
  assert.equal(match.matchedName, "Brickies sand for paving bedding");
});

test("fails closed when more than one approved paving-bedding item exists", () => {
  const match = findApprovedMaterialMatch([
    item("brickies", "Brickies sand for paving bedding", "m3"),
    item("washed", "Washed sand for paving bedding", "m3"),
  ], "Bedding material", "bedding");
  assert.equal(match.itemId, null);
  assert.equal(match.confidence, "none");
});

test("extracts the actual Flagstone product from a semicolon product line", () => {
  assert.equal(inferPaverMaterialName("Flagstone Classic; Flagstone 60 Charcoal Haz pavers.\nBase: 50mm cracker dust."), "Flagstone Classic");
});

test("recovers a named paver product even when the word pavers is missing", () => {
  assert.equal(inferPaverMaterialName("FLAGSTONE 60 CHARCOAL\nSupplier notes 53.00 per sqm including GST."), "FLAGSTONE 60 CHARCOAL");
});

test("never treats existing pictured removal pavers as the replacement product", () => {
  const context = "Remove existing pavers pictured and remove 100mm soil.\nFLAGSTONE 60 CHARCOAL pavers; 50mm cracker dust base; 80mm brickies sand bedding; 5m haunching";
  assert.equal(inferPaverMaterialName(context), "FLAGSTONE 60 CHARCOAL");
});

test("does not invent an approved paver match when Flagstone is absent", () => {
  const items = [item("atlas1", "Atlas Nuovo Pave 190x190x60mm", "m2"), item("atlas2", "Atlas Easi Pave 230x115x60mm", "m2")];
  const match = findApprovedMaterialMatch(items, inferPaverMaterialName("Flagstone Classic; Flagstone 60 Charcoal Haz pavers.\nBase: 50mm cracker dust."), "paver");
  assert.equal(match.itemId, null);
});

test("extracts Nuovo Pave range instead of collapsing it to generic Pave", () => {
  const context = "Access good for brick barrow.\nNuovo Pave charcoal pavers, 190x190x60 mm, with one-course limestone border.\nNo excavation.";
  assert.equal(inferPaverMaterialName(context), "Nuovo Pave");
});

test("matches Nuovo Pave to the correct approved item and keeps estimator override path open", () => {
  const items = [item("easi", "Atlas Easi Pave 230x115x60mm", "m2"), item("nuovo", "Atlas Nuovo Pave 190x190x60mm", "m2")];
  const match = findApprovedMaterialMatch(items, "Nuovo Pave", "paver");
  assert.equal(match.itemId, "nuovo");
  assert.equal(match.confidence, "strong");
  assert.equal(match.target, "Pavers");
  assert.equal(match.requestedTarget, "Nuovo Pave");
});

test("successful approved matches use the generic material slot so a contractor can deliberately override the suggestion", () => {
  const match = findApprovedMaterialMatch([item("easi", "Atlas Easi Pave 230x115x60mm", "m2")], "Easi Pave", "paver");
  assert.equal(match.itemId, "easi");
  assert.equal(match.target, "Pavers");
  assert.equal(match.requestedTarget, "Easi Pave");
});

test("captures estimator-supplied reference pricing without approving it", () => {
  const reference = extractSupplierPriceReference("Supplier notes 53.00 per sqm including GST, excluding cartage; pack price 393.13.");
  assert.deepEqual(reference, { perSquareMetreIncGst: 53, perPackIncGst: 393.13, cartageExcluded: true });
  assert.equal(formatSupplierPriceReference(reference), "$53.00/m² inc GST · $393.13/pack inc GST · cartage excluded");
});

test("rounds display quantities while preserving calculation values elsewhere", () => {
  assert.equal(formatMaterialQuantity("5.00904"), "5.01"); assert.equal(formatMaterialQuantity("4.08144"), "4.08"); assert.equal(formatMaterialQuantity("46.38"), "46.38"); assert.equal(formatMaterialQuantity("5"), "5");
});
