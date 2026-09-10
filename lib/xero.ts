import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type XeroQuoteLine = {
  lineNumber: number;
  itemName: string;
  lineSellCentsExGst: number;
  gstCents: number;
  lineTotalCentsIncGst: number;
};

export type XeroQuoteBundle = {
  customer: {
    id: string;
    displayName: string;
    email?: string | null;
    phone?: string | null;
  };
  quote: {
    quoteNumber: number;
    versionId: string;
    versionNumber: number;
  };
  calculation: {
    subtotalCentsExGst: number;
    gstCents: number;
    totalCentsIncGst: number;
  };
  lines: XeroQuoteLine[];
};

export type XeroSyncClaim = {
  jobId: string;
  businessId: string;
  quoteVersionId: string;
  contactIdempotencyKey: string;
  invoiceIdempotencyKey: string;
  tenantId: string;
  encryptedAccessToken: string;
  encryptedRefreshToken: string;
  accessTokenExpiresAt: string;
  tokenVersion: number;
  acceptedAt: string;
  existingContactId?: string | null;
  settings: {
    revenueAccountCode: string;
    gstTaxType: string;
    gstFreeTaxType: string;
    invoiceDueDays: number;
  };
  bundle: XeroQuoteBundle;
};

export type XeroContactRecord = { ContactID: string; ContactNumber?: string };
export type XeroInvoiceRecord = {
  InvoiceID: string;
  InvoiceNumber?: string;
  Status?: string;
  SubTotal?: number;
  TotalTax?: number;
  Total?: number;
};

export type XeroSyncTransport = {
  findContact(contactNumber: string): Promise<XeroContactRecord | null>;
  createContact(payload: Record<string, unknown>, idempotencyKey: string): Promise<XeroContactRecord>;
  findInvoice(invoiceNumber: string): Promise<XeroInvoiceRecord | null>;
  createInvoice(payload: Record<string, unknown>, idempotencyKey: string): Promise<XeroInvoiceRecord>;
};

function requireUuid(value: string, label: string): string {
  const clean = String(value ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clean)) {
    throw new Error(`${label} must be a UUID`);
  }
  return clean;
}

function requireIntegerCents(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} must be non-negative integer cents`);
  return value;
}

function centsToAmount(value: number): number {
  return requireIntegerCents(value, "Amount") / 100;
}

function amountToCents(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) throw new Error("Xero returned an invalid monetary amount");
  return Math.round(amount * 100);
}

function dateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) throw new Error("Accepted quote timestamp is invalid");
  return date.toISOString().slice(0, 10);
}

function addUtcDays(iso: string, days: number): string {
  if (!Number.isInteger(days) || days < 0 || days > 365) throw new Error("Xero invoice due days are invalid");
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) throw new Error("Accepted quote timestamp is invalid");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function xeroContactNumber(customerId: string): string {
  return `QQ-${requireUuid(customerId, "Customer id")}`;
}

export function xeroInvoiceNumber(quoteNumber: number, versionNumber: number): string {
  if (!Number.isSafeInteger(quoteNumber) || quoteNumber < 1) throw new Error("Quote number is invalid");
  if (!Number.isSafeInteger(versionNumber) || versionNumber < 1) throw new Error("Quote version is invalid");
  return `QQ-${String(quoteNumber).padStart(4, "0")}-V${versionNumber}`;
}

export function buildXeroContactPayload(bundle: XeroQuoteBundle): Record<string, unknown> {
  const name = bundle.customer.displayName.trim();
  if (name.length < 2 || name.length > 255) throw new Error("Customer name is invalid for Xero");
  const contact: Record<string, unknown> = {
    Name: name,
    ContactNumber: xeroContactNumber(bundle.customer.id),
  };
  const email = String(bundle.customer.email ?? "").trim().toLowerCase();
  if (email) contact.EmailAddress = email.slice(0, 255);
  return contact;
}

export function buildXeroInvoicePayload(claim: XeroSyncClaim, contactId: string): Record<string, unknown> {
  const bundle = claim.bundle;
  const xeroContactId = requireUuid(contactId, "Xero contact id");
  requireIntegerCents(bundle.calculation.subtotalCentsExGst, "Quote subtotal");
  requireIntegerCents(bundle.calculation.gstCents, "Quote GST");
  requireIntegerCents(bundle.calculation.totalCentsIncGst, "Quote total");
  if (bundle.calculation.subtotalCentsExGst + bundle.calculation.gstCents !== bundle.calculation.totalCentsIncGst) {
    throw new Error("Immutable quote totals do not reconcile");
  }
  if (!Array.isArray(bundle.lines) || bundle.lines.length === 0) throw new Error("Accepted quote has no Xero invoice lines");

  const lineSubtotal = bundle.lines.reduce((sum, line) => sum + requireIntegerCents(line.lineSellCentsExGst, "Line subtotal"), 0);
  const lineGst = bundle.lines.reduce((sum, line) => sum + requireIntegerCents(line.gstCents, "Line GST"), 0);
  const lineTotal = bundle.lines.reduce((sum, line) => sum + requireIntegerCents(line.lineTotalCentsIncGst, "Line total"), 0);
  if (lineSubtotal !== bundle.calculation.subtotalCentsExGst || lineGst !== bundle.calculation.gstCents || lineTotal !== bundle.calculation.totalCentsIncGst) {
    throw new Error("Immutable quote lines do not reconcile with the saved pricing snapshot");
  }

  const invoiceNumber = xeroInvoiceNumber(bundle.quote.quoteNumber, bundle.quote.versionNumber);
  return {
    Type: "ACCREC",
    Contact: { ContactID: xeroContactId },
    Date: dateOnly(claim.acceptedAt),
    DueDate: addUtcDays(claim.acceptedAt, claim.settings.invoiceDueDays),
    LineAmountTypes: "Exclusive",
    InvoiceNumber: invoiceNumber,
    Reference: `QuickQuote Q-${String(bundle.quote.quoteNumber).padStart(4, "0")} v${bundle.quote.versionNumber}`,
    Status: "DRAFT",
    LineItems: bundle.lines.map((line) => ({
      Description: line.itemName.trim().slice(0, 4000) || `QuickQuote line ${line.lineNumber}`,
      Quantity: 1,
      UnitAmount: centsToAmount(line.lineSellCentsExGst),
      AccountCode: claim.settings.revenueAccountCode,
      TaxType: line.gstCents === 0 ? claim.settings.gstFreeTaxType : claim.settings.gstTaxType,
    })),
  };
}

export function assertXeroInvoiceMatchesAcceptedQuote(invoice: XeroInvoiceRecord, claim: XeroSyncClaim): void {
  requireUuid(invoice.InvoiceID, "Xero invoice id");
  const expectedNumber = xeroInvoiceNumber(claim.bundle.quote.quoteNumber, claim.bundle.quote.versionNumber);
  if (invoice.InvoiceNumber !== expectedNumber) throw new Error("Xero invoice number does not match the accepted quote version");
  if (String(invoice.Status ?? "").toUpperCase() !== "DRAFT") throw new Error("Xero invoice is not a draft");
  if (amountToCents(invoice.SubTotal) !== claim.bundle.calculation.subtotalCentsExGst
    || amountToCents(invoice.TotalTax) !== claim.bundle.calculation.gstCents
    || amountToCents(invoice.Total) !== claim.bundle.calculation.totalCentsIncGst) {
    throw new Error("Xero invoice totals do not match the immutable QuickQuote pricing snapshot");
  }
}

export async function syncAcceptedQuoteWithXero(claim: XeroSyncClaim, transport: XeroSyncTransport): Promise<{
  contactId: string;
  invoiceId: string;
  invoiceNumber: string;
  recoveredExistingContact: boolean;
  recoveredExistingInvoice: boolean;
}> {
  const contactNumber = xeroContactNumber(claim.bundle.customer.id);
  let contact: XeroContactRecord | null = claim.existingContactId
    ? { ContactID: requireUuid(claim.existingContactId, "Existing Xero contact id"), ContactNumber: contactNumber }
    : await transport.findContact(contactNumber);
  const recoveredExistingContact = contact !== null;
  if (!contact) contact = await transport.createContact(buildXeroContactPayload(claim.bundle), claim.contactIdempotencyKey);
  const contactId = requireUuid(contact.ContactID, "Xero contact id");

  const invoiceNumber = xeroInvoiceNumber(claim.bundle.quote.quoteNumber, claim.bundle.quote.versionNumber);
  let invoice = await transport.findInvoice(invoiceNumber);
  const recoveredExistingInvoice = invoice !== null;
  if (!invoice) invoice = await transport.createInvoice(buildXeroInvoicePayload(claim, contactId), claim.invoiceIdempotencyKey);
  assertXeroInvoiceMatchesAcceptedQuote(invoice, claim);

  return {
    contactId,
    invoiceId: requireUuid(invoice.InvoiceID, "Xero invoice id"),
    invoiceNumber,
    recoveredExistingContact,
    recoveredExistingInvoice,
  };
}

function decodeEncryptionKey(keyBase64: string): Buffer {
  const clean = keyBase64.trim();
  const key = Buffer.from(clean, "base64");
  if (key.length !== 32) throw new Error("XERO_TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes");
  return key;
}

export function encryptXeroToken(token: string, keyBase64: string): string {
  if (!token || token.length < 20) throw new Error("Xero token is invalid");
  const key = decodeEncryptionKey(keyBase64);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function decryptXeroToken(value: string, keyBase64: string): string {
  const [version, ivEncoded, tagEncoded, cipherEncoded, ...extra] = String(value ?? "").split(".");
  if (version !== "v1" || !ivEncoded || !tagEncoded || !cipherEncoded || extra.length) throw new Error("Encrypted Xero token format is invalid");
  const key = decodeEncryptionKey(keyBase64);
  const iv = Buffer.from(ivEncoded, "base64url");
  const tag = Buffer.from(tagEncoded, "base64url");
  const ciphertext = Buffer.from(cipherEncoded, "base64url");
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) throw new Error("Encrypted Xero token is invalid");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function xeroAuthenticationEventId(accessToken: string): string | null {
  try {
    const parts = accessToken.split(".");
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
    const candidate = payload.authentication_event_id ?? payload.auth_event_id ?? payload.authEventId;
    const value = typeof candidate === "string" ? candidate.trim() : "";
    return /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value) ? value : null;
  } catch {
    return null;
  }
}
