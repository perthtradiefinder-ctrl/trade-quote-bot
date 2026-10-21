import assert from "node:assert/strict";
import test from "node:test";

import { groupCustomerPricingLines } from "../src/features/quotes/customer-scope.ts";
import { renderCustomerQuotePdf, type CustomerQuoteBundle } from "../lib/customer-quote-pdf.ts";

const subtotalCentsExGst = 450000;
const gstCents = 45000;
const totalCentsIncGst = 495000;

const savedLines = [{
  line_number: 1,
  item_name: "TEST ONLY - Paving supply and install",
  item_type: "material",
  line_total_cents_inc_gst: totalCentsIncGst,
}];

test("45 m² demonstration quote: UI groups immutable GST-inclusive cents exactly once", () => {
  const groups = groupCustomerPricingLines(savedLines);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].totalCentsIncGst, totalCentsIncGst);
  assert.equal(groups.reduce((sum, group) => sum + group.totalCentsIncGst, 0), totalCentsIncGst);
  assert.equal(subtotalCentsExGst + gstCents, totalCentsIncGst);
});

function exampleBundle(): CustomerQuoteBundle {
  return {
    schemaVersion: 1,
    business: {
      id: "11111111-1111-4111-8111-111111111111",
      displayName: "STAGING TEST PAVING CONTRACTOR",
      legalName: "STAGING TEST PAVING CONTRACTOR",
      abn: null,
      contactName: "Tester",
      contactEmail: null,
      contactPhone: null,
      addressLine1: null,
      suburb: "Joondalup",
      state: "WA",
      postcode: "6027",
      gstRegistered: true,
      currencyCode: "AUD",
    },
    customer: { id: "22222222-2222-4222-8222-222222222222", displayName: "TEST CUSTOMER", email: null, phone: null },
    job: { id: "33333333-3333-4333-8333-333333333333", label: "TEST - Carramar Driveway", description: null, addressLine1: null, suburb: "Carramar", state: "WA", postcode: "6031" },
    quote: { id: "44444444-4444-4444-8444-444444444444", quoteNumber: 1, status: "draft", versionId: "55555555-5555-4555-8555-555555555555", versionNumber: 1, createdAt: "2026-10-21T00:00:00Z" },
    document: { customerMessage: "TEST ONLY - assumed 45 m²", assumptions: ["Site dimensions unverified"], exclusions: ["Not valid for customer issue"], confirmationItems: [], paymentTerms: "TEST ONLY", validUntil: null },
    calculation: { engineVersion: "pricing-v2", inputHash: "a".repeat(64), subtotalCentsExGst, gstCents, totalCentsIncGst, depositCentsIncGst: 0 },
    lines: [{
      lineNumber: 1, itemCode: "DEMO-PAVE-100", itemName: "TEST ONLY - Paving supply and install",
      itemType: "material", unitCode: "m2", quantity: "45", priceBookVersionNumber: 1,
      lineSellCentsExGst: subtotalCentsExGst, gstCents, lineTotalCentsIncGst: totalCentsIncGst,
    }],
    pdf: null,
  };
}

test("45 m² customer PDF preserves $4,500 + $450 = $4,950 and hides internal profitability", () => {
  const bytes = renderCustomerQuotePdf(exampleBundle());
  const pdf = new TextDecoder().decode(bytes);
  assert.match(pdf, /\\$4,500\\.00/);
  assert.match(pdf, /\\$450\\.00/);
  assert.match(pdf, /\\$4,950\\.00/);
  assert.doesNotMatch(pdf, /Gross profit|Gross margin|Cost ex GST|Unit cost|Markup/i);
  assert.doesNotMatch(pdf, /DEMO-PAVE-100/);
});

test("customer PDF rejects a saved total that differs from saved GST-inclusive lines", () => {
  const bad = exampleBundle();
  bad.calculation.totalCentsIncGst += 1;
  assert.throws(() => renderCustomerQuotePdf(bad), /does not match the immutable saved total/);
});
