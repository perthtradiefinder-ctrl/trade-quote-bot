import assert from "node:assert/strict";
import test from "node:test";
import { groupCustomerQuoteLines, renderCustomerQuotePdf, type CustomerQuoteBundle } from "../lib/customer-quote-pdf.ts";
import { renderCustomerQuoteSvg } from "../lib/customer-quote-image.ts";
import { groupCustomerPricingLines } from "../src/features/quotes/customer-scope.ts";

const cases = [
  { types: ["material"], title: "Paving materials", description: "approved materials" },
  { types: ["labour"], title: "Paving installation", description: "installation" },
  { types: ["equipment"], title: "Paving works", description: "approved equipment" },
  { types: ["material", "labour"], title: "Paving works - supply & installation", description: "approved materials and installation" },
  { types: ["material"], name: "TEST ONLY paving supply and install", title: "Paving works - supply & installation", description: "approved materials and installation" },
  { types: ["material"], name: "TEST ONLY paving supply & installation", title: "Paving works - supply & installation", description: "approved materials and installation" },
  { types: ["disposal"], title: "Removal & waste disposal", description: "Approved disposal allowance" },
  { types: ["delivery"], title: "Additional quoted works", description: "Other approved charges" },
];

function fixture(types: string[], name = "INTERNAL SKU DO NOT SHOW"): CustomerQuoteBundle {
  return {
    schemaVersion: 1,
    business: { id: "11111111-1111-4111-8111-111111111111", displayName: "CONTROLLED QA CONTRACTOR", gstRegistered: true },
    customer: { id: "22222222-2222-4222-8222-222222222222", displayName: "TEST CUSTOMER ONLY", email: "test@example.invalid" },
    job: { id: "33333333-3333-4333-8333-333333333333", label: "TEST ONLY 45 m2 paving" },
    quote: { id: "44444444-4444-4444-8444-444444444444", quoteNumber: 901, status: "draft", versionId: "55555555-5555-4555-8555-555555555555", versionNumber: 1, createdAt: "2026-10-26T00:00:00Z" },
    document: { customerMessage: "Controlled export verification only.", assumptions: [], exclusions: [] },
    calculation: { engineVersion: "pricing-v2", inputHash: "a".repeat(64), subtotalCentsExGst: 450000, gstCents: 45000, totalCentsIncGst: 495000, depositCentsIncGst: 0 },
    lines: types.map((itemType, i) => ({ lineNumber: i + 1, itemCode: "PRIVATE-CODE", itemName: name, itemType, unitCode: "m2", quantity: "45", priceBookVersionNumber: 1, lineSellCentsExGst: 450000 / types.length, gstCents: 45000 / types.length, lineTotalCentsIncGst: 495000 / types.length })),
  };
}

for (const sample of cases) test(`saved categories ${sample.types.join("+")} ${sample.name ?? ""} agree across web, PDF and JPEG source`, () => {
  const input = fixture(sample.types, sample.name);
  const group = groupCustomerQuoteLines(input)[0];
  assert.equal(group.title, sample.title);
  assert.ok(group.description.includes(sample.description));
  const web = groupCustomerPricingLines(input.lines.map(l => ({ item_name: l.itemName, item_type: l.itemType, line_total_cents_inc_gst: l.lineTotalCentsIncGst })))[0];
  assert.equal(web.description, group.description);
  assert.equal(web.title.replace(" – ", " - "), group.title);
  assert.equal(web.totalCentsIncGst, 495000);
  // Extra internal fields must be ignored even when present at runtime.
  Object.assign(input.calculation, { totalCostCentsExGst: 919191, grossProfitCentsExGst: 828282, grossMarginBasisPoints: 7373, markupBasisPoints: 6464 });
  Object.assign(input.lines[0], { unitCostCentsExGst: 565656, lineCostCentsExGst: 474747 });
  const pdf = new TextDecoder().decode(renderCustomerQuotePdf(input));
  const svg = renderCustomerQuoteSvg(input).svg;
  for (const output of [pdf, svg]) {
    assert.match(output, /\$4,950\.00 inc GST/);
    assert.match(output, /\$4,500\.00/);
    assert.match(output, /\$450\.00/);
    assert.doesNotMatch(output, /INTERNAL SKU|PRIVATE-CODE|unit.?cost|line.?cost|gross.?profit|gross.?margin|markup|margin|919191|828282|565656|474747/i);
    assert.doesNotMatch(output, /installation labour|base and bedding preparation|edge haunching|compaction equipment/i);
  }
});

test("zero GST exports identify that GST is not charged, including with hidden summary", () => {
  const input = fixture(["material"]);
  input.business.gstRegistered = false;
  input.calculation = { ...input.calculation, subtotalCentsExGst: 495000, gstCents: 0 };
  input.lines[0] = { ...input.lines[0], lineSellCentsExGst: 495000, gstCents: 0 };
  input.presentation = { includeQuoteSummary: false, showGst: false };
  for (const output of [new TextDecoder().decode(renderCustomerQuotePdf(input)), renderCustomerQuoteSvg(input).svg]) {
    assert.match(output, /\$4,950\.00 GST not charged/);
    assert.doesNotMatch(output, /inc GST/);
  }
});
