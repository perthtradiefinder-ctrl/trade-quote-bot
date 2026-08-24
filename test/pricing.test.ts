import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  PRICING_ENGINE_VERSION,
  audDollarsToCents,
  calculateQuote,
  decimalQuantityToMicrounits,
  formatAudCents,
  type PricingInput,
  type PricingLineInput,
} from "../lib/pricing.ts";

function line(overrides: Partial<PricingLineInput> = {}): PricingLineInput {
  return {
    lineId: "line-1",
    itemCode: "PAV-001",
    itemName: "Concrete paver",
    itemType: "material",
    unitCode: "m2",
    quantity: "10",
    pricingMode: "cost_plus",
    unitCostCentsExGst: 3200,
    unitSellCentsExGst: null,
    wasteBasisPoints: 1000,
    gstApplicable: true,
    source: { kind: "price_book_item_version", itemId: "item-1", version: 1 },
    ...overrides,
  };
}

function quote(overrides: Partial<PricingInput> = {}): PricingInput {
  return {
    businessId: "business-1",
    currencyCode: "AUD",
    gstRegistered: true,
    gstRateBasisPoints: 1000,
    defaultMarkupBasisPoints: 3000,
    depositBasisPoints: 0,
    depositItemTypes: ["material"],
    lines: [line()],
    ...overrides,
  };
}

test("pins pricing-v2 to the matching Supabase compatibility migration", async () => {
  assert.equal(PRICING_ENGINE_VERSION, "pricing-v2");
  const migration = await readFile(
    new URL("../supabase/migrations/20260824140758_pricing_v2_quantity_scale_compatibility.sql", import.meta.url),
    "utf8"
  );
  assert.match(migration, /calculation_version = 'pricing-v1'/);
  assert.match(migration, /quantity_scale := 1000000;/);
  assert.match(migration, /calculation_version = 'pricing-v2'/);
  assert.match(migration, /quantity_scale := 100000;/);
  assert.match(migration, /'calculationVersion', calculation_version/);
});

test("parses quantities into exact hundred-thousandths", () => {
  assert.equal(decimalQuantityToMicrounits("12.34567"), 1_234_567n);
  assert.equal(decimalQuantityToMicrounits("0.00001"), 1n);
});

test("rejects floating-point, scientific and over-precision quantity inputs", () => {
  assert.throws(() => decimalQuantityToMicrounits("1e2"), /decimal string/);
  assert.throws(() => decimalQuantityToMicrounits("1.000001"), /decimal string/);
  assert.throws(() => decimalQuantityToMicrounits("0"), /greater than zero/);
});

test("parses AUD input to exact cents and formats only at the boundary", () => {
  assert.equal(audDollarsToCents("95.10"), 9510);
  assert.equal(audDollarsToCents("95.1"), 9510);
  assert.equal(formatAudCents(1_234_567), "$12,345.67");
  assert.throws(() => audDollarsToCents("95.101"), /two decimal places/);
});

test("calculates the paving cost-plus golden example", () => {
  const result = calculateQuote(quote());
  assert.equal(result.calculationVersion, PRICING_ENGINE_VERSION);
  assert.equal(result.lines[0].quantityMicrounits, "1000000");
  assert.equal(result.lines[0].costQuantityMicrounits, "1100000");
  assert.equal(result.lines[0].lineCostCentsExGst, 35_200);
  assert.equal(result.lines[0].lineSellCentsExGst, 45_760);
  assert.equal(result.gstCents, 4_576);
  assert.equal(result.totalCentsIncGst, 50_336);
  assert.equal(result.grossMarginBasisPoints, 2308);
});

test("fixed sell rates bill base quantity while waste affects known cost only", () => {
  const result = calculateQuote(quote({
    lines: [line({
      quantity: "10.5",
      pricingMode: "fixed_sell",
      unitCostCentsExGst: 5000,
      unitSellCentsExGst: 9500,
      markupBasisPoints: null,
    })],
  }));
  assert.equal(result.lines[0].lineCostCentsExGst, 57_750);
  assert.equal(result.lines[0].lineSellCentsExGst, 99_750);
  assert.equal(result.gstCents, 9_975);
  assert.equal(result.totalCentsIncGst, 109_725);
});

test("uses a line markup override without mutating the global default", () => {
  const result = calculateQuote(quote({ lines: [line({ markupBasisPoints: 5000 })] }));
  assert.equal(result.lines[0].lineSellCentsExGst, 52_800);
  assert.equal(result.inputSnapshot.defaultMarkupBasisPoints, 3000);
});

test("rounds fractional cents half-up", () => {
  const result = calculateQuote(quote({
    gstRegistered: false,
    lines: [line({
      quantity: "0.5",
      pricingMode: "fixed_sell",
      unitCostCentsExGst: null,
      unitSellCentsExGst: 1,
      wasteBasisPoints: 0,
    })],
  }));
  assert.equal(result.subtotalCentsExGst, 1);
});

test("calculates GST per line and respects GST-free lines", () => {
  const result = calculateQuote(quote({
    lines: [
      line({ lineId: "gst", quantity: "1", pricingMode: "fixed_sell", unitCostCentsExGst: 100, unitSellCentsExGst: 100, wasteBasisPoints: 0 }),
      line({ lineId: "free", quantity: "1", pricingMode: "fixed_sell", unitCostCentsExGst: 100, unitSellCentsExGst: 100, wasteBasisPoints: 0, gstApplicable: false }),
    ],
  }));
  assert.equal(result.subtotalCentsExGst, 200);
  assert.equal(result.gstCents, 10);
  assert.equal(result.totalCentsIncGst, 210);
});

test("charges no GST when the business is not GST registered", () => {
  const result = calculateQuote(quote({ gstRegistered: false }));
  assert.equal(result.gstCents, 0);
  assert.equal(result.totalCentsIncGst, result.subtotalCentsExGst);
});

test("calculates a material deposit from GST-inclusive eligible lines", () => {
  const result = calculateQuote(quote({ depositBasisPoints: 2000 }));
  assert.equal(result.depositCentsIncGst, 10_067);
});

test("excludes non-material lines from a material deposit", () => {
  const result = calculateQuote(quote({
    depositBasisPoints: 5000,
    lines: [line({ itemType: "labour" })],
  }));
  assert.equal(result.depositCentsIncGst, 0);
});

test("marks quote cost and profit incomplete when a fixed sell line has no cost", () => {
  const result = calculateQuote(quote({
    lines: [line({ pricingMode: "fixed_sell", unitCostCentsExGst: null, unitSellCentsExGst: 9500 })],
  }));
  assert.equal(result.costStatus, "incomplete");
  assert.equal(result.totalCostCentsExGst, null);
  assert.equal(result.grossProfitCentsExGst, null);
  assert.equal(result.grossMarginBasisPoints, null);
});

test("supports negative gross profit and margin without hiding it", () => {
  const result = calculateQuote(quote({
    gstRegistered: false,
    lines: [line({ pricingMode: "fixed_sell", unitCostCentsExGst: 200, unitSellCentsExGst: 100, wasteBasisPoints: 0 })],
  }));
  assert.equal(result.grossProfitCentsExGst, -1000);
  assert.equal(result.grossMarginBasisPoints, -10_000);
});

test("requires a fixed sell rate for fixed_sell", () => {
  assert.throws(
    () => calculateQuote(quote({ lines: [line({ pricingMode: "fixed_sell", unitSellCentsExGst: null })] })),
    /required for fixed_sell/
  );
});

test("requires a cost and rejects an ambiguous sell rate for cost_plus", () => {
  assert.throws(
    () => calculateQuote(quote({ lines: [line({ unitCostCentsExGst: null })] })),
    /required for cost_plus/
  );
  assert.throws(
    () => calculateQuote(quote({ lines: [line({ unitSellCentsExGst: 100 })] })),
    /must be null for cost_plus/
  );
});

test("rejects duplicate line identifiers", () => {
  assert.throws(() => calculateQuote(quote({ lines: [line(), line()] })), /duplicate lineId/);
});

test("rejects empty quotes and invalid basis-point inputs", () => {
  assert.throws(() => calculateQuote(quote({ lines: [] })), /between 1 and 500/);
  assert.throws(() => calculateQuote(quote({ gstRateBasisPoints: 10_001 })), /gstRateBasisPoints/);
  assert.throws(() => calculateQuote(quote({ depositBasisPoints: -1 })), /depositBasisPoints/);
  assert.throws(() => calculateQuote(quote({ lines: [line({ wasteBasisPoints: 10_001 })] })), /wasteBasisPoints/);
});

test("rejects unknown units, item types and currencies", () => {
  assert.throws(() => calculateQuote(quote({ lines: [line({ unitCode: "bucket" })] })), /unitCode/);
  assert.throws(() => calculateQuote(quote({ lines: [line({ itemType: "mystery" })] })), /itemType/);
  assert.throws(() => calculateQuote({ ...quote(), currencyCode: "USD" as "AUD" }), /currencyCode/);
});

test("normalizes semantically equal quantities to the same input hash", () => {
  const first = calculateQuote(quote({ lines: [line({ quantity: "10.0" })] }));
  const second = calculateQuote(quote({ lines: [line({ quantity: "10.00000" })] }));
  assert.equal(first.inputHash, second.inputHash);
  assert.equal(first.inputSnapshot.lines[0].quantity, "10");
});

test("is deterministic, does not mutate inputs and freezes snapshots", () => {
  const input = quote();
  const original = structuredClone(input);
  const first = calculateQuote(input);
  const second = calculateQuote(input);
  assert.deepEqual(first, second);
  assert.deepEqual(input, original);
  assert.equal(Object.isFrozen(first), true);
  assert.equal(Object.isFrozen(first.inputSnapshot.lines[0]), true);
});

test("rejects results that exceed JavaScript safe integer output", () => {
  assert.throws(
    () => calculateQuote(quote({
      lines: [line({
        quantity: "1000000000",
        pricingMode: "fixed_sell",
        unitCostCentsExGst: null,
        unitSellCentsExGst: Number.MAX_SAFE_INTEGER,
        wasteBasisPoints: 0,
      })],
    })),
    /safe integer range/
  );
});
