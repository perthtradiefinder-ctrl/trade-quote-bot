import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_QUOTE_PRESENTATION,
  normalizeQuoteBuilderDraft,
  normalizeQuotePresentation,
} from "../src/features/quotes/presentation.ts";

test("quote presentation accepts display controls but discards unknown financial-like fields", () => {
  const presentation = normalizeQuotePresentation({
    includeHeroImage: false,
    showGst: false,
    customNotes: " Customer note ",
    includeCustomNotes: true,
    totalCentsIncGst: 1,
    markupBasisPoints: 99999,
    wasteBasisPoints: 99999,
    unitCostCentsExGst: 1,
  });

  assert.equal(presentation.includeHeroImage, false);
  assert.equal(presentation.showGst, false);
  assert.equal(presentation.customNotes, "Customer note");
  assert.equal("totalCentsIncGst" in presentation, false);
  assert.equal("markupBasisPoints" in presentation, false);
  assert.equal("wasteBasisPoints" in presentation, false);
  assert.equal("unitCostCentsExGst" in presentation, false);
});

test("quote presentation ignores malformed display values and keeps safe defaults", () => {
  const presentation = normalizeQuotePresentation({
    includeScope: "no",
    showSubtotalExGst: 0,
    customNotes: 123,
  });
  assert.equal(presentation.includeScope, DEFAULT_QUOTE_PRESENTATION.includeScope);
  assert.equal(presentation.showSubtotalExGst, DEFAULT_QUOTE_PRESENTATION.showSubtotalExGst);
  assert.equal(presentation.customNotes, "");
});

test("custom customer note is bounded and removed when the section is disabled", () => {
  const bounded = normalizeQuotePresentation({ includeCustomNotes: true, customNotes: "x".repeat(3000) });
  assert.equal(bounded.customNotes?.length, 2000);
  const disabled = normalizeQuotePresentation({ includeCustomNotes: false, customNotes: "should disappear" });
  assert.equal(disabled.customNotes, "");
});

test("builder draft accepts only a valid makeover UUID and protected presentation fields", () => {
  const draft = normalizeQuoteBuilderDraft({
    makeoverId: "11111111-1111-4111-8111-111111111111",
    presentation: { includeTerms: false, totalCentsIncGst: 100 },
    calculation: { totalCentsIncGst: 100 },
  });
  assert.equal(draft.makeoverId, "11111111-1111-4111-8111-111111111111");
  assert.equal(draft.presentation.includeTerms, false);
  assert.equal("totalCentsIncGst" in draft.presentation, false);
  assert.deepEqual(Object.keys(draft).sort(), ["makeoverId", "presentation"]);
});
