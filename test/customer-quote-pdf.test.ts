import test from "node:test";
import assert from "node:assert/strict";
import { renderCustomerQuotePdf, type CustomerQuoteBundle } from "../lib/customer-quote-pdf.ts";

function bundle(): CustomerQuoteBundle {
  return {
    schemaVersion: 1,
    business: {
      id: "11111111-1111-4111-8111-111111111111",
      displayName: "Perth Paving and Landscapes",
      legalName: "Perth Paving and Landscapes Pty Ltd",
      abn: "12 345 678 901",
      contactName: "Estimator",
      contactEmail: "quotes@example.com",
      contactPhone: "0400 000 000",
      addressLine1: "1 Paving Way",
      suburb: "Perth",
      state: "WA",
      postcode: "6000",
      gstRegistered: true,
      currencyCode: "AUD",
    },
    customer: {
      id: "22222222-2222-4222-8222-222222222222",
      displayName: "Sample Customer",
      email: "customer@example.com",
      phone: null,
    },
    job: {
      id: "33333333-3333-4333-8333-333333333333",
      label: "Driveway paving",
      description: null,
      addressLine1: "10 Customer Rd",
      suburb: "Perth",
      state: "WA",
      postcode: "6000",
    },
    quote: {
      id: "44444444-4444-4444-8444-444444444444",
      quoteNumber: 12,
      status: "draft",
      versionId: "55555555-5555-4555-8555-555555555555",
      versionNumber: 2,
      createdAt: "2026-08-27T12:00:00Z",
    },
    document: {
      customerMessage: "Supply and install paving to the confirmed driveway area.",
      assumptions: ["Access remains suitable for a brick barrow."],
      exclusions: ["Supplier cartage is excluded unless separately approved."],
      confirmationItems: [],
      paymentTerms: "Payment due within 7 days.",
      validUntil: "2026-09-10",
    },
    calculation: {
      engineVersion: "pricing-v2",
      inputHash: "a".repeat(64),
      subtotalCentsExGst: 100000,
      gstCents: 10000,
      totalCentsIncGst: 110000,
      depositCentsIncGst: 22000,
    },
    lines: [
      {
        lineNumber: 1,
        itemCode: "PAVER",
        itemName: "Internal paver SKU",
        itemType: "material",
        unitCode: "m2",
        quantity: "20",
        priceBookVersionNumber: 3,
        lineSellCentsExGst: 80000,
        gstCents: 8000,
        lineTotalCentsIncGst: 88000,
      },
      {
        lineNumber: 2,
        itemCode: "TIP",
        itemName: "Internal disposal SKU",
        itemType: "disposal",
        unitCode: "each",
        quantity: "1",
        priceBookVersionNumber: 1,
        lineSellCentsExGst: 20000,
        gstCents: 2000,
        lineTotalCentsIncGst: 22000,
      },
    ],
    pdf: null,
  };
}

test("customer PDF is deterministic and uses the immutable saved customer totals", () => {
  const first = renderCustomerQuotePdf(bundle());
  const second = renderCustomerQuotePdf(bundle());
  assert.deepEqual(first, second);
  assert.ok(first.byteLength > 1000);

  const text = new TextDecoder().decode(first);
  assert.match(text, /^%PDF-1\.4/);
  assert.match(text, /Perth Paving and Landscapes/);
  assert.match(text, /Sample Customer/);
  assert.match(text, /Q-0012/);
  assert.match(text, /\$1,100\.00/);
  assert.match(text, /Removal & waste disposal/);
  assert.doesNotMatch(text, /Internal paver SKU/);
  assert.doesNotMatch(text, /Internal disposal SKU/);
  assert.doesNotMatch(text, /Gross profit|Gross margin|Cost ex GST/);
});

test("customer PDF refuses a grouping total that differs from the immutable quote total", () => {
  const invalid = bundle();
  invalid.calculation.totalCentsIncGst += 1;
  assert.throws(() => renderCustomerQuotePdf(invalid), /does not match the immutable saved total/);
});
