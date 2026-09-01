import assert from "node:assert/strict";
import test from "node:test";
import { extractAreaMeasurements, formatAreaMeasurements } from "../lib/intake-measurements.ts";
import { hasUnsupportedNumericMeasurement, sanitizePhotoNumericNotes } from "../lib/intake-photo-safety.ts";
import { classifyPavingService } from "../lib/intake-service.ts";

test("calculates Mum's three explicitly measured paving areas", () => {
  const result = extractAreaMeasurements(`
Good access for brick barrow.
Flagstone Classic; Flagstone 60 Charcoal Haze, 330 x 165 x 60 mm.
Remove existing pavers and 100 mm of soil over the job.
Three areas: 6.9 x 1.9 m, 6.5 x 1.5 m, and 16.8 x 1.4 m.
`);

  assert.equal(result.totalAreaM2, 46.38);
  assert.deepEqual(result.measurements, [
    { lengthM: 6.9, widthM: 1.9, areaM2: 13.11 },
    { lengthM: 6.5, widthM: 1.5, areaM2: 9.75 },
    { lengthM: 16.8, widthM: 1.4, areaM2: 23.52 },
  ]);
  assert.equal(
    formatAreaMeasurements(result.measurements),
    "Area 1: 6.9 x 1.9 m = 13.11 m²; Area 2: 6.5 x 1.5 m = 9.75 m²; Area 3: 16.8 x 1.4 m = 23.52 m²",
  );
});

test("supports dimensions listed under an areas-in-metres heading", () => {
  const result = extractAreaMeasurements(`
3 areas in metres
6.9 x 1.9
6.5 x 1.5
16.8 x 1.4
`);
  assert.equal(result.totalAreaM2, 46.38);
  assert.equal(result.measurements.length, 3);
});

test("does not assume metres when the live transcript omits the unit", () => {
  const result = extractAreaMeasurements(`
3 areas to pave and match:
6.9 x 1.9
6.5 x 1.5
16.8 x 1.4
`);
  assert.equal(result.totalAreaM2, null);
  assert.deepEqual(result.measurements, []);
});

test("does not treat paver millimetre product dimensions as paving area", () => {
  const result = extractAreaMeasurements("Flagstone 60 Charcoal Haze, dimensions 330 x 165 x 60 mm.");
  assert.equal(result.totalAreaM2, null);
  assert.deepEqual(result.measurements, []);
});

test("counts two identically sized areas separately", () => {
  const result = extractAreaMeasurements("Areas: 5 x 2 m and 5 x 2 m.");
  assert.equal(result.totalAreaM2, 20);
  assert.equal(result.measurements.length, 2);
});

test("drops photo-inferred numeric access width that is absent from estimator text", () => {
  const result = sanitizePhotoNumericNotes({
    accessNotes: "1.5m-wide access along side of house, with garage entry to backyard.",
    materialNotes: "FLAGSTONE 60 CHARCOAL pavers; 5m haunching.",
    demolitionNotes: "Remove existing pavers and 100mm of soil.",
    otherNotes: [],
    requiresConfirmation: ["serviceType", "demolitionNotes", "materialNotes"],
  }, "Good access for brick barrow. Remove pavers also 100mm of soil over job. 5m edging. FLAGSTONE 60 CHARCOAL.");

  assert.equal(result.accessNotes, null);
  assert.equal(result.materialNotes, "FLAGSTONE 60 CHARCOAL pavers; 5m haunching.");
  assert.equal(result.demolitionNotes, "Remove existing pavers and 100mm of soil.");
  assert.deepEqual(result.requiresConfirmation, ["serviceType", "demolitionNotes", "materialNotes", "accessNotes"]);
});

test("keeps numeric notes when the estimator supplied the same measurement", () => {
  const result = sanitizePhotoNumericNotes({
    accessNotes: "1.5m-wide access along side of house.",
    otherNotes: [],
    requiresConfirmation: [],
  }, "Access is 1.5 m wide along side of house.");

  assert.equal(result.accessNotes, "1.5m-wide access along side of house.");
  assert.deepEqual(result.requiresConfirmation, []);
});

test("treats metres/m and sqm/msq/m² as equivalent estimator measurements", () => {
  const estimatorText = `Side access is 1.1 metres wide. Approximately 22 metres from driveway to work area.
Install 6 metres of channel drain.
Lift and remove existing pavers from 22 sqm only.
Remove 70 mm of soil from 31 msq only.`;

  const result = sanitizePhotoNumericNotes({
    accessNotes: "1.1 m wide side access; 22 m from driveway to work area.",
    materialNotes: "Install 6 m of channel drain.",
    demolitionNotes: "Remove 22 m² of existing pavers; excavate 31 m² to 70 mm.",
    otherNotes: [],
    requiresConfirmation: [],
  }, estimatorText);

  assert.equal(result.accessNotes, "1.1 m wide side access; 22 m from driveway to work area.");
  assert.equal(result.materialNotes, "Install 6 m of channel drain.");
  assert.equal(result.demolitionNotes, "Remove 22 m² of existing pavers; excavate 31 m² to 70 mm.");
  assert.deepEqual(result.requiresConfirmation, []);
});

test("still rejects a genuinely different numeric measurement after unit normalization", () => {
  assert.equal(hasUnsupportedNumericMeasurement("Access is 1.2 m wide.", "Access is 1.1 metres wide."), true);
});

test("explicit removal of existing pavers overrides an AI new-installation guess", () => {
  assert.equal(
    classifyPavingService("New paving installation", "Remove existing pavers and 100 mm of soil over the job."),
    "Remove and replace paving",
  );
});

test("recognises natural remove-pavers wording from the live job", () => {
  assert.equal(
    classifyPavingService("New paving installation", "Access good for brick barrow. Remove pavers also 100mm of soil over job."),
    "Remove and replace paving",
  );
});

test("keeps a genuine new paving job as a new installation", () => {
  assert.equal(
    classifyPavingService("New paving installation", "Bare sand area. Install new paving. Good brick barrow access."),
    "New paving installation",
  );
});
