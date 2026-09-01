import assert from "node:assert/strict";
import test from "node:test";
import { applyPavingIntakeFacts, extractPavingIntakeFacts } from "../lib/intake-paving-facts.ts";

const liveUatText = `3 areas paving
6.9 x 1.9 m
6.5 x 1.5 m
16.8 x 1.4 m

Access
1.5 metres width access side of house and garage entry to backyard

Removal:
Remove 23.5 sqm of Existing pavers
Remove 18mm of soil from job

Base:
50mm brickies sand

Paver:
FLAGSTONE 60 CHARCOAL
5m Haunching`;

test("maps brickies sand depth to bedding even under a Base heading", () => {
  assert.deepEqual(extractPavingIntakeFacts(liveUatText), {
    baseDepthMm: null,
    beddingDepthMm: 50,
    existingPaversRemovalAreaM2: 23.5,
  });

  const result = applyPavingIntakeFacts({
    baseDepthMm: 50,
    beddingDepthMm: null,
    demolitionNotes: null,
    requiresConfirmation: ["beddingDepthMm", "demolitionNotes"],
  }, liveUatText);

  assert.equal(result.baseDepthMm, null);
  assert.equal(result.beddingDepthMm, 50);
  assert.deepEqual(result.requiresConfirmation, []);
});

test("preserves explicit partial existing-paver demolition area separately", () => {
  const result = applyPavingIntakeFacts({ demolitionNotes: "Photos show areas prepared for paving.", requiresConfirmation: ["demolitionNotes"] }, liveUatText);
  assert.equal(result.existingPaversRemovalAreaM2, 23.5);
  assert.match(String(result.demolitionNotes), /Remove 23\.5 m² of existing pavers\./i);
  assert.match(String(result.demolitionNotes), /Photos show areas prepared for paving\./i);
  assert.deepEqual(result.requiresConfirmation, []);
});

test("extracts natural estimator wording with sqm and msq", () => {
  assert.equal(extractPavingIntakeFacts("Remove existing pavers from 18 sqm only.").existingPaversRemovalAreaM2, 18);
  assert.equal(extractPavingIntakeFacts("Remove existing pavers from 18 msq only.").existingPaversRemovalAreaM2, 18);

  const result = applyPavingIntakeFacts({
    demolitionNotes: null,
    requiresConfirmation: ["existingPaversRemovalAreaM2", "demolitionNotes"],
  }, "Remove existing pavers from 18 msq only.");
  assert.equal(result.existingPaversRemovalAreaM2, 18);
  assert.deepEqual(result.requiresConfirmation, []);
});

test("accepts compound removal wording from the complex live UAT", () => {
  const text = "Lift and remove existing pavers from 22 sqm only.";
  const result = applyPavingIntakeFacts({
    demolitionNotes: null,
    requiresConfirmation: ["existingPaversRemovalAreaM2", "demolitionNotes"],
  }, text);
  assert.equal(result.existingPaversRemovalAreaM2, 22);
  assert.deepEqual(result.requiresConfirmation, []);
});

test("accepts common paver-removal synonyms without changing the field meaning", () => {
  assert.equal(extractPavingIntakeFacts("Lift existing paving over 12 sqm").existingPaversRemovalAreaM2, 12);
  assert.equal(extractPavingIntakeFacts("Take up 9 m2 of pavers").existingPaversRemovalAreaM2, 9);
  assert.equal(extractPavingIntakeFacts("Pull up paving across 7 m sq").existingPaversRemovalAreaM2, 7);
});

test("does not invent bedding or demolition quantities when not explicitly supplied", () => {
  const result = extractPavingIntakeFacts("50mm cracker dust base. Existing paving visible in photos.");
  assert.deepEqual(result, { baseDepthMm: null, beddingDepthMm: null, existingPaversRemovalAreaM2: null });
});
