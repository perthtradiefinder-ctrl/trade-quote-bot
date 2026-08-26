import assert from "node:assert/strict";
import test from "node:test";
import { extractAreaMeasurements, formatAreaMeasurements } from "../lib/intake-measurements.ts";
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
