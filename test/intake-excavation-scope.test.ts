import assert from "node:assert/strict";
import test from "node:test";
import { detectPartialExcavationScope } from "../lib/intake-excavation-scope.ts";

test("detects exact iPhone UAT partial excavation instruction", () => {
  const result = detectPartialExcavationScope(`Removal:\nRemove 23.5 sqm of Existing pavers\nRemove 50mm from 20 sqm`);
  assert.deepEqual(result, { appliesToWholePavingArea: false, partialAreaM2: 20, depthMm: 50 });
});

test("does not block ordinary whole-job excavation wording", () => {
  const result = detectPartialExcavationScope("Excavate 100mm over whole job");
  assert.equal(result.appliesToWholePavingArea, true);
});
