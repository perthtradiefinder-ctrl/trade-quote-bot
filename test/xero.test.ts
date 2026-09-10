import assert from "node:assert/strict";
import test from "node:test";

import {
  assertXeroInvoiceMatchesAcceptedQuote,
  buildXeroContactPayload,
  buildXeroInvoicePayload,
  decryptXeroToken,
  encryptXeroToken,
  syncAcceptedQuoteWithXero,
  xeroContactNumber,
  xeroInvoiceNumber,
  type XeroContactRecord,
  type XeroInvoiceRecord,
  type XeroSyncClaim,
} from "../lib/xero.ts";

const claim: XeroSyncClaim = {
  jobId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  businessId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  quoteVersionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  contactIdempotencyKey: "quickquote:contact:11111111-1111-4111-8111-111111111111",
  invoiceIdempotencyKey: "quickquote:invoice:cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  tenantId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  encryptedAccessToken: "not-used-by-pure-sync-test",
  encryptedRefreshToken: "not-used-by-pure-sync-test",
  accessTokenExpiresAt: "2026-09-10T12:30:00.000Z",
  tokenVersion: 1,
  acceptedAt: "2026-09-09T18:07:53.037Z",
  existingContactId: null,
  settings: {
    revenueAccountCode: "200",
    gstTaxType: "OUTPUT",
    gstFreeTaxType: "EXEMPTOUTPUT",
    invoiceDueDays: 7,
  },
  bundle: {
    customer: {
      id: "11111111-1111-4111-8111-111111111111",
      displayName: "Gate 6 Test Customer",
      email: "gate6@example.com",
      phone: null,
    },
    quote: {
      quoteNumber: 3,
      versionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      versionNumber: 5,
    },
    calculation: {
      subtotalCentsExGst: 10_000,
      gstCents: 800,
      totalCentsIncGst: 10_800,
    },
    lines: [
      {
        lineNumber: 1,
        itemName: "Paving works",
        lineSellCentsExGst: 8_000,
        gstCents: 800,
        lineTotalCentsIncGst: 8_800,
      },
      {
        lineNumber: 2,
        itemName: "GST-free allowance",
        lineSellCentsExGst: 2_000,
        gstCents: 0,
        lineTotalCentsIncGst: 2_000,
      },
    ],
  },
};

const contactId = "22222222-2222-4222-8222-222222222222";
const invoiceId = "33333333-3333-4333-8333-333333333333";

function matchingInvoice(): XeroInvoiceRecord {
  return {
    InvoiceID: invoiceId,
    InvoiceNumber: "QQ-0003-V5",
    Status: "DRAFT",
    SubTotal: 100,
    TotalTax: 8,
    Total: 108,
  };
}

test("Xero identifiers and payloads are deterministic and preserve immutable cents", () => {
  assert.equal(xeroContactNumber(claim.bundle.customer.id), "QQ-11111111-1111-4111-8111-111111111111");
  assert.equal(xeroInvoiceNumber(3, 5), "QQ-0003-V5");

  const contact = buildXeroContactPayload(claim.bundle);
  assert.equal(contact.Name, "Gate 6 Test Customer");
  assert.equal(contact.ContactNumber, "QQ-11111111-1111-4111-8111-111111111111");

  const invoice = buildXeroInvoicePayload(claim, contactId) as any;
  assert.equal(invoice.Type, "ACCREC");
  assert.equal(invoice.Status, "DRAFT");
  assert.equal(invoice.InvoiceNumber, "QQ-0003-V5");
  assert.equal(invoice.Date, "2026-09-09");
  assert.equal(invoice.DueDate, "2026-09-16");
  assert.equal(invoice.LineAmountTypes, "Exclusive");
  assert.deepEqual(invoice.LineItems.map((line: any) => [line.UnitAmount, line.TaxType]), [[80, "OUTPUT"], [20, "EXEMPTOUTPUT"]]);

  assert.doesNotThrow(() => assertXeroInvoiceMatchesAcceptedQuote(matchingInvoice(), claim));
  assert.throws(
    () => assertXeroInvoiceMatchesAcceptedQuote({ ...matchingInvoice(), Total: 108.01 }, claim),
    /totals do not match/i,
  );
});

test("encrypted Xero tokens round-trip with AES-256-GCM and reject tampering", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const token = "xero-access-token-for-gate-six-testing-123456789";
  const encrypted = encryptXeroToken(token, key);
  assert.notEqual(encrypted, token);
  assert.equal(decryptXeroToken(encrypted, key), token);
  const tampered = `${encrypted.slice(0, -1)}${encrypted.endsWith("A") ? "B" : "A"}`;
  assert.throws(() => decryptXeroToken(tampered, key));
});

test("contact retry recovers a remotely-created contact instead of duplicating it", async () => {
  const contacts = new Map<string, XeroContactRecord>();
  const invoices = new Map<string, XeroInvoiceRecord>();
  let contactCreates = 0;
  let invoiceCreates = 0;

  const transport = {
    async findContact(number: string) { return contacts.get(number) ?? null; },
    async createContact(payload: Record<string, unknown>) {
      contactCreates += 1;
      const number = String(payload.ContactNumber);
      const created = { ContactID: contactId, ContactNumber: number };
      contacts.set(number, created);
      throw new Error("simulated response loss after Xero created contact");
    },
    async findInvoice(number: string) { return invoices.get(number) ?? null; },
    async createInvoice() {
      invoiceCreates += 1;
      const created = matchingInvoice();
      invoices.set(String(created.InvoiceNumber), created);
      return created;
    },
  };

  await assert.rejects(() => syncAcceptedQuoteWithXero(claim, transport));
  const result = await syncAcceptedQuoteWithXero(claim, transport);
  assert.equal(result.contactId, contactId);
  assert.equal(result.invoiceId, invoiceId);
  assert.equal(result.recoveredExistingContact, true);
  assert.equal(contactCreates, 1);
  assert.equal(invoiceCreates, 1);
});

test("invoice retry recovers the deterministic draft invoice instead of duplicating it", async () => {
  const contactNumber = xeroContactNumber(claim.bundle.customer.id);
  const contacts = new Map<string, XeroContactRecord>([[contactNumber, { ContactID: contactId, ContactNumber: contactNumber }]]);
  const invoices = new Map<string, XeroInvoiceRecord>();
  let invoiceCreates = 0;

  const transport = {
    async findContact(number: string) { return contacts.get(number) ?? null; },
    async createContact() { throw new Error("contact creation should not run"); },
    async findInvoice(number: string) { return invoices.get(number) ?? null; },
    async createInvoice() {
      invoiceCreates += 1;
      const created = matchingInvoice();
      invoices.set(String(created.InvoiceNumber), created);
      throw new Error("simulated response loss after Xero created invoice");
    },
  };

  await assert.rejects(() => syncAcceptedQuoteWithXero(claim, transport));
  const result = await syncAcceptedQuoteWithXero(claim, transport);
  assert.equal(result.recoveredExistingInvoice, true);
  assert.equal(result.invoiceId, invoiceId);
  assert.equal(invoiceCreates, 1);
});
