import test from "node:test";
import assert from "node:assert/strict";
import { calculateEdgingHaunchingQuantities } from "../lib/quantities/edging.ts";

const recipe = {
  sandShovelsPer10m: "16",
  shovelLitres: "6",
  cementBagsPer10m: "1",
  cementBagKg: "20",
};

test("5m edging uses the approved half-recipe exactly", () => {
  const result = calculateEdgingHaunchingQuantities("5", recipe);
  assert.deepEqual(result, {
    edgingM: "5",
    brickiesSandShovels: "8",
    brickiesSandLitres: "48",
    brickiesSandM3: "0.048",
    cementBags: "0.5",
    cementKg: "10",
  });
});

test("10m edging uses 16 shovels and one 20kg cement bag", () => {
  const result = calculateEdgingHaunchingQuantities("10", recipe);
  assert.equal(result.brickiesSandShovels, "16");
  assert.equal(result.brickiesSandM3, "0.096");
  assert.equal(result.cementBags, "1");
  assert.equal(result.cementKg, "20");
});

test("zero edging returns zero consumption without inventing a minimum", () => {
  const result = calculateEdgingHaunchingQuantities("0", recipe);
  assert.equal(result.brickiesSandM3, "0");
  assert.equal(result.cementBags, "0");
});
