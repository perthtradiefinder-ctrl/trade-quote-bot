import assert from "node:assert/strict";
import test from "node:test";
import { calculatePaverBorderPlan } from "../src/features/quotes/paver-border.ts";

test("subtracts a confirmed one-course border from the measured paving area", () => {
  const plan = calculatePaverBorderPlan("13.41", "22.18", "190", "1");
  assert.equal(plan.borderAreaM2, "4.2142");
  assert.equal(plan.mainFieldAreaM2, "9.1958");
  assert.equal(Number(plan.borderAreaM2) + Number(plan.mainFieldAreaM2), 13.41);
});

test("supports multiple deterministic courses", () => {
  const plan = calculatePaverBorderPlan("20", "10", "200", "2");
  assert.equal(plan.borderAreaM2, "4");
  assert.equal(plan.mainFieldAreaM2, "16");
});

test("rejects a border that consumes or exceeds the total paving area", () => {
  assert.throws(() => calculatePaverBorderPlan("3", "20", "190", "1"), /less than the total paving area/);
});

test("requires contractor-confirmed positive border run and width", () => {
  assert.throws(() => calculatePaverBorderPlan("13.41", "0", "190", "1"), /Border run must be greater than zero/);
  assert.throws(() => calculatePaverBorderPlan("13.41", "10", "0", "1"), /Border course width must be greater than zero/);
});
