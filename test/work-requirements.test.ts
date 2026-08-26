import test from "node:test";
import assert from "node:assert/strict";
import { detectOperationalRequirements, newWorkCostLine, workCostLinesReady } from "../src/features/quotes/work.ts";

const TEST_JOB = `
Side access is approximately 900 mm wide, with no bobcat access. Move materials by wheelbarrow approximately 25 m from the front. Two mobilisations required for the separate stages.
Customer supplying 600 x 400 x 40 mm pavers. Allow for handling, cutting and laying. Allow 7% waste.
Allow disposal of excavated spoil. Allow plate compactor hire and brick saw cutting.
Allow a 4 m channel drain along the house side, connected to the existing drainage point.
Extra cutting is required around an air-conditioning unit, a garden bed and several corners.
Allow two site clean-ups.
`;

test("detects the operational requirements in the St James stress-test job", () => {
  const requirements = detectOperationalRequirements(TEST_JOB);
  const byKind = new Map(requirements.map((item) => [item.kind, item]));

  assert.equal(byKind.get("restricted_access")?.detail.includes("900 mm"), true);
  assert.equal(byKind.get("manual_haul")?.explicitQuantity, "25");
  assert.equal(byKind.get("mobilisation")?.explicitQuantity, "2");
  assert.equal(byKind.get("site_cleanup")?.explicitQuantity, "2");
  assert.equal(byKind.get("plate_compactor")?.explicitQuantity, null);
  assert.equal(byKind.get("brick_saw")?.explicitQuantity, null);
  assert.equal(byKind.get("spoil_disposal")?.kind, "spoil_disposal");
  assert.equal(byKind.get("channel_drain")?.explicitQuantity, "4");
  assert.equal(byKind.get("drain_connection")?.explicitQuantity, "1");
  assert.equal(byKind.get("extra_cutting")?.kind, "extra_cutting");
  assert.equal(byKind.get("paving_labour")?.kind, "paving_labour");
});

test("does not invent operational requirements from an empty description", () => {
  assert.deepEqual(detectOperationalRequirements(""), []);
});

test("work lines allow blank unused rows but reject incomplete or zero priced rows", () => {
  const blank = newWorkCostLine("line-1");
  assert.equal(workCostLinesReady([blank]), true);
  assert.equal(workCostLinesReady([{ ...blank, itemId: "item-1" }]), false);
  assert.equal(workCostLinesReady([{ ...blank, itemId: "item-1", quantity: "0" }]), false);
  assert.equal(workCostLinesReady([{ ...blank, itemId: "item-1", quantity: "2" }]), true);
  assert.equal(workCostLinesReady([{ ...blank, quantity: "2" }]), false);
});
