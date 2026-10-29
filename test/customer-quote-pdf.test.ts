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
    customer: { id: "22222222-2222-4222-8222-222222222222", displayName: "Sample Customer", email: "customer@example.com", phone: null },
    job: { id: "33333333-3333-4333-8333-333333333333", label: "Driveway paving", description: null, addressLine1: "10 Customer Rd", suburb: "Perth", state: "WA", postcode: "6000" },
    quote: { id: "44444444-4444-4444-8444-444444444444", quoteNumber: 12, status: "draft", versionId: "55555555-5555-4555-8555-555555555555", versionNumber: 2, createdAt: "2026-09-09T04:00:00Z" },
    document: { customerMessage: "Supply and install paving to the confirmed driveway area.", assumptions: ["Access remains suitable for a brick barrow."], exclusions: ["Supplier cartage is excluded unless separately approved."], confirmationItems: [], paymentTerms: "Payment due within 7 days.", validUntil: "2026-09-30" },
    calculation: { engineVersion: "pricing-v2", inputHash: "a".repeat(64), subtotalCentsExGst: 100000, gstCents: 10000, totalCentsIncGst: 110000, depositCentsIncGst: 22000 },
    lines: [
      { lineNumber: 1, itemCode: "PAVER", itemName: "Internal paver SKU", itemType: "material", unitCode: "m2", quantity: "20", priceBookVersionNumber: 3, lineSellCentsExGst: 80000, gstCents: 8000, lineTotalCentsIncGst: 88000 },
      { lineNumber: 2, itemCode: "TIP", itemName: "Internal disposal SKU", itemType: "disposal", unitCode: "each", quantity: "1", priceBookVersionNumber: 1, lineSellCentsExGst: 20000, gstCents: 2000, lineTotalCentsIncGst: 22000 },
    ],
    pdf: null,
  };
}

test("customer PDF is deterministic and uses immutable saved customer totals", () => {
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

test("customer PDF quoted works only describes saved line categories", () => {
  const input = bundle();
  input.calculation = { ...input.calculation, subtotalCentsExGst: 153082, gstCents: 15309, totalCentsIncGst: 168391, depositCentsIncGst: 0 };
  input.lines = [
    { lineNumber: 1, itemCode: "NUOVO", itemName: "Atlas Nuovo Pave 190x190x60mm", itemType: "material", unitCode: "m2", quantity: "13.41", priceBookVersionNumber: 1, lineSellCentsExGst: 65199, gstCents: 6520, lineTotalCentsIncGst: 71719 },
    { lineNumber: 2, itemCode: "SAND", itemName: "Brickies sand for paving bedding", itemType: "material", unitCode: "m3", quantity: "0.59004", priceBookVersionNumber: 1, lineSellCentsExGst: 5578, gstCents: 558, lineTotalCentsIncGst: 6136 },
    { lineNumber: 3, itemCode: "LAB2", itemName: "Landscape labourer", itemType: "labour", unitCode: "hour", quantity: "8", priceBookVersionNumber: 1, lineSellCentsExGst: 39426, gstCents: 3943, lineTotalCentsIncGst: 43369 },
    { lineNumber: 4, itemCode: "LAB4", itemName: "Skilled landscaper", itemType: "labour", unitCode: "hour", quantity: "8", priceBookVersionNumber: 1, lineSellCentsExGst: 42879, gstCents: 4288, lineTotalCentsIncGst: 47167 },
  ];
  const text = new TextDecoder().decode(renderCustomerQuotePdf(input));
  assert.match(text, /Paving works - supply & installation/);
  assert.match(text, /Includes approved materials and installation for the quoted scope/);
  assert.doesNotMatch(text, /base and bedding preparation|compaction equipment|edge haunching/);
  assert.match(text, /\$1,683\.91/);
});

test("customer PDF refuses a grouping total that differs from immutable quote total", () => {
  const invalid = bundle();
  invalid.calculation.totalCentsIncGst += 1;
  assert.throws(() => renderCustomerQuotePdf(invalid), /does not match the immutable saved total/);
});

test("customer PDF uses immutable branding and presentation controls without changing total", () => {
  const input = bundle();
  input.branding = {
    displayName: "Paps Stacked Paving",
    legalName: "Paps Stacked Paving Pty Ltd",
    abn: "11 111 111 111",
    contactEmail: "saved@example.com",
    primaryColor: "#1F2328",
    accentColor: "#FF6400",
    tagline: "Built right from the ground up",
  };
  input.presentation = {
    includeProjectDetails: false,
    includeSelectedProducts: true,
    includeScope: false,
    includeInclusions: false,
    includeExclusions: false,
    includeQuoteSummary: true,
    includeTerms: false,
    includeCustomNotes: true,
    showSubtotalExGst: false,
    showGst: false,
    showDepositAndBalance: false,
    customNotes: "Customer-facing note only.",
  };
  input.visual = {
    makeoverId: "66666666-6666-4666-8666-666666666666",
    visualSpec: {
      product: "Atlas Nuovo Pave",
      size: "190 x 190 x 60 mm",
      mainColour: "Charcoal",
      pattern: "Straight / stack bond",
      border: { enabled: true, colour: "Limestone", courses: 1, position: "1 course inset" },
    },
    disclaimer: "Concept only.",
  };
  const text = new TextDecoder().decode(renderCustomerQuotePdf(input));
  assert.match(text, /Paps Stacked Paving/);
  assert.match(text, /Built right from the ground up/);
  assert.match(text, /Atlas Nuovo Pave/);
  assert.match(text, /Limestone/);
  assert.match(text, /Customer-facing note only/);
  assert.match(text, /\$1,100\.00/);
  assert.doesNotMatch(text, /Subtotal ex GST/);
  assert.doesNotMatch(text, /GST\)/);
  assert.doesNotMatch(text, /Scope of works/);
});

test("PDF preserves square and cubic metres with ASCII-safe WinAnsi escapes", () => {
  const input = bundle();
  input.document.customerMessage = "Supply 45 m² of paving with 1.8 m³ of bedding.";
  input.document.assumptions = ["Measured area: 45 m². Volume: 1.8 m³."];
  const bytes = renderCustomerQuotePdf(input);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes(String.raw`45 m\262`));
  assert.ok(text.includes(String.raw`1.8 m\263`));
  assert.match(text, /\/Encoding \/WinAnsiEncoding/);
  assert.doesNotMatch(text, /45 m\?|1\.8 m\?/);
  assert.ok(bytes.every(byte => byte < 128), "PDF offsets and stream lengths remain byte-accurate ASCII");
  assert.deepEqual(bytes, renderCustomerQuotePdf(input));
});
