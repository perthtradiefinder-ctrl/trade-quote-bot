import assert from "node:assert/strict";
import test from "node:test";
import { detectPartialExcavationScope } from "../lib/intake-excavation-scope.ts";
import { sanitizePhotoNumericNotes } from "../lib/intake-photo-safety.ts";

const partialText = `Remove existing pavers from 18 sqm only.\nRemove 50 mm of soil from 25 msq only.`;

test("detects exact estimator shorthand using sqm and msq", () => {
  const result = detectPartialExcavationScope(partialText);
  assert.deepEqual(result, { appliesToWholePavingArea: false, partialAreaM2: 25, depthMm: 50 });
});

test("also accepts m² and m2 excavation wording", () => {
  assert.deepEqual(detectPartialExcavationScope("Remove 50mm of soil from 25 m²"), { appliesToWholePavingArea: false, partialAreaM2: 25, depthMm: 50 });
  assert.deepEqual(detectPartialExcavationScope("Remove 50mm of soil from 25 m2"), { appliesToWholePavingArea: false, partialAreaM2: 25, depthMm: 50 });
});

test("does not block ordinary whole-job excavation wording", () => {
  const result = detectPartialExcavationScope("Excavate 100mm over whole job");
  assert.equal(result.appliesToWholePavingArea, true);
});

test("partial-area depth cannot become the whole-job excavation depth", () => {
  const result = sanitizePhotoNumericNotes({
    excavationDepthMm: 50,
    demolitionNotes: "Remove existing pavers from 18 sqm; remove 50 mm of soil from 25 msq.",
    otherNotes: [],
    requiresConfirmation: ["excavationAreaM2", "excavationDepthMm"],
  }, partialText);

  assert.equal(result.excavationAreaM2, 25);
  assert.equal(result.excavationDepthMm, 50);
  assert.deepEqual(result.otherNotes, ["Partial excavation: 25 m² at 50 mm; limited to this scope area."]);
  assert.deepEqual(result.requiresConfirmation, []);
});

test("whole-job excavation remains available to deterministic quantities", () => {
  const result = sanitizePhotoNumericNotes({ excavationDepthMm: 100, otherNotes: [], requiresConfirmation: [] }, "Excavate 100mm over whole job");
  assert.equal(result.excavationDepthMm, 100);
});
