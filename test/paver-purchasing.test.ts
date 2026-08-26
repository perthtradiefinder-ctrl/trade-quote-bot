import assert from "node:assert/strict";
import test from "node:test";
import { calculatePaverPurchasePlan, type MaterialPurchaseRule } from "../src/features/quotes/paver-purchasing.ts";

const rule: MaterialPurchaseRule = {
  business_id: "business",
  item_id: "flagstone",
  price_book_version_number: 2,
  rule_type: "full_pack",
  measured_unit_code: "m2",
  units_per_pack: 135,
  units_per_measured_unit: 18.2,
  waste_basis_points: 500,
  supplier_pack_price_cents_inc_gst: 39313,
};

test("46.38m2 Flagstone job rounds 5% waste to seven full packs", () => {
  const plan = calculatePaverPurchasePlan("46.38", rule);
  assert.equal(plan.targetAreaM2, "48.699");
  assert.equal(plan.packs, "7");
  assert.equal(plan.packCoverageM2, "7.41758");
  assert.equal(plan.suppliedAreaM2, "51.92308");
});

test("full-pack plan never rounds down below waste target", () => {
  const plan = calculatePaverPurchasePlan("46.38", rule);
  assert.ok(Number(plan.suppliedAreaM2) >= Number(plan.targetAreaM2));
  assert.ok((Number(plan.packs) - 1) * Number(plan.packCoverageM2) < Number(plan.targetAreaM2));
});
