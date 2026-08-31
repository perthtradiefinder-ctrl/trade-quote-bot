import assert from "node:assert/strict";
import test from "node:test";
import { detectPartialExcavationScope } from "../lib/intake-excavation-scope.ts";
import { sanitizePhotoNumericNotes } from "../lib/intake-photo-safety.ts";

const partialText = `Removal:\nRemove 23.5 sqm of Existing pavers\nRemove 50mm from 20 sqm`;

test("detects exact iPhone UAT partial excavation instruction", () => {
  const result = detectPartialExcavationScope(partialText);
  assert.deepEqual(result, { appliesToWholePavingArea: false, partialAreaM2: 20, depthMm: 50 });
});

test("does not block ordinary whole-job excavation wording", () => {
  const result = detectPartialExcavationScope("Excavate 100mm over whole job");
  assert.equal(result.appliesToWholePavingArea, true);
});

test("partial-area depth cannot become the whole-job excavation depth", () => {
  const result = sanitizePhotoNumericNotes({
    excavationDepthMm: 50,
    demolitionNotes: "Remove 23.5 sqm of existing pavers and remove 50mm from 20 sqm.",
    otherNotes: [],
    requiresConfirmation: [],
  }, partialText);

  assert.equal(result.excavationDepthMm, null);
  assert.deepEqual(result.otherNotes, ["Partial excavation: 20 m² at 50 mm; not applied as whole-job excavation depth."]);
});

test("whole-job excavation remains available to deterministic quantities", () => {
  const result = sanitizePhotoNumericNotes({ excavationDepthMm: 100, otherNotes: [], requiresConfirmation: [] }, "Excavate 100mm over whole job");
  assert.equal(result.excavationDepthMm, 100);
});
