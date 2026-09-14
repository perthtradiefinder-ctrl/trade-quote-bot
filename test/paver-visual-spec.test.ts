import assert from "node:assert/strict";
import test from "node:test";
import { productShapeInstruction, visualBorderBandPx, visualInsetCourses, visualModuleRatio } from "../src/lib/paver-visual.ts";

test("square module ratio stays 1:1", () => {
  assert.equal(visualModuleRatio({ moduleWidthMm: 190, moduleHeightMm: 190 }), 1);
  assert.match(productShapeInstruction({ shape: "square", moduleWidthMm: 190, moduleHeightMm: 190 }), /square 1:1/i);
});

test("Flagstone module ratio remains 2:1", () => {
  assert.equal(visualModuleRatio({ moduleWidthMm: 330, moduleHeightMm: 165 }), 2);
  assert.match(productShapeInstruction({ shape: "rectangle", moduleWidthMm: 330, moduleHeightMm: 165 }), /2\.00:1/);
});

test("border course band is deterministic and increases with courses", () => {
  const one = visualBorderBandPx({ canvasWidth: 1000, canvasHeight: 800, polygonWidth: 600, polygonHeight: 400, courses: 1 });
  const two = visualBorderBandPx({ canvasWidth: 1000, canvasHeight: 800, polygonWidth: 600, polygonHeight: 400, courses: 2 });
  assert.equal(one, 14);
  assert.equal(two, 28);
});

test("visual inset positions map to deterministic course offsets", () => {
  assert.equal(visualInsetCourses("Outer edge"), 0);
  assert.equal(visualInsetCourses("1 course inset"), 1);
  assert.equal(visualInsetCourses("2 courses inset"), 2);
  assert.equal(visualInsetCourses("Custom inset"), 0);
});
