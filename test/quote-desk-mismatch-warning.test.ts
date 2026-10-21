import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/pages/QuoteDetailPage.tsx", import.meta.url), "utf8");

test("financial mismatch warning is not triggered by pending contractor approval", () => {
  assert.match(source, /const exportBlocked = !totalsMatch \\|\\| !approved;/);
  assert.match(source, /\\{!totalsMatch \\? <div[^>]*>Customer document total does not match the saved immutable quote total\\./);
  assert.doesNotMatch(source, /\\{exportBlocked \\? <div[^>]*>Customer document total does not match the saved immutable quote total\\./);
});
