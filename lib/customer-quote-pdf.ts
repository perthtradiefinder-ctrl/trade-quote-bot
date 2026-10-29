export type CustomerQuotePresentation = {
  includeHeroImage?: boolean;
  includeBeforePhoto?: boolean;
  includeProjectDetails?: boolean;
  includeSelectedProducts?: boolean;
  includeScope?: boolean;
  includeInclusions?: boolean;
  includeExclusions?: boolean;
  includeQuoteSummary?: boolean;
  includeTerms?: boolean;
  includeCustomNotes?: boolean;
  showSubtotalExGst?: boolean;
  showGst?: boolean;
  showDepositAndBalance?: boolean;
  customNotes?: string;
};

export type CustomerQuoteBranding = {
  displayName?: string | null;
  legalName?: string | null;
  abn?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  website?: string | null;
  logoStoragePath?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  tagline?: string | null;
};

export type CustomerQuoteVisual = {
  makeoverId?: string;
  visualSpec?: Record<string, unknown>;
  disclaimer?: string;
  sourceBucketId?: string;
  sourceObjectPath?: string;
  conceptBucketId?: string;
  conceptObjectPath?: string;
} | null;

export type CustomerQuoteBundle = {
  schemaVersion: number;
  business: {
    id: string;
    displayName: string;
    legalName?: string | null;
    abn?: string | null;
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    addressLine1?: string | null;
    addressLine2?: string | null;
    suburb?: string | null;
    state?: string | null;
    postcode?: string | null;
    website?: string | null;
    gstRegistered?: boolean;
    currencyCode?: string | null;
  };
  customer: { id: string; displayName: string; email?: string | null; phone?: string | null };
  job: { id: string; label: string; description?: string | null; addressLine1?: string | null; suburb?: string | null; state?: string | null; postcode?: string | null };
  quote: { id: string; quoteNumber: number | string; status: string; versionId: string; versionNumber: number; createdAt: string };
  document: { customerMessage: string; assumptions: string[]; exclusions: string[]; confirmationItems?: string[]; paymentTerms?: string | null; validUntil?: string | null };
  calculation: { engineVersion: string; inputHash: string; subtotalCentsExGst: number; gstCents: number; totalCentsIncGst: number; depositCentsIncGst: number };
  lines: Array<{ lineNumber: number; itemCode: string; itemName: string; itemType: string; unitCode: string; quantity: string; priceBookVersionNumber: number; lineSellCentsExGst: number; gstCents: number; lineTotalCentsIncGst: number }>;
  presentation?: CustomerQuotePresentation | null;
  branding?: CustomerQuoteBranding | null;
  visual?: CustomerQuoteVisual;
  pdf?: { id: string; bucketId: string; objectPath: string; sha256Checksum: string; byteSize: number; createdAt: string } | null;
};

export type CustomerQuoteGroup = { key: "works" | "disposal" | "additional"; title: string; description: string; totalCentsIncGst: number };

const DEFAULT_PRESENTATION: Required<Omit<CustomerQuotePresentation, "customNotes">> & { customNotes: string } = {
  includeHeroImage: true,
  includeBeforePhoto: false,
  includeProjectDetails: true,
  includeSelectedProducts: true,
  includeScope: true,
  includeInclusions: true,
  includeExclusions: true,
  includeQuoteSummary: true,
  includeTerms: true,
  includeCustomNotes: false,
  showSubtotalExGst: true,
  showGst: true,
  showDepositAndBalance: true,
  customNotes: "",
};

export function customerQuotePresentation(bundle: CustomerQuoteBundle): typeof DEFAULT_PRESENTATION {
  const source = bundle.presentation ?? {};
  const result = { ...DEFAULT_PRESENTATION };
  for (const key of Object.keys(DEFAULT_PRESENTATION) as Array<keyof typeof DEFAULT_PRESENTATION>) {
    if (key === "customNotes") continue;
    if (typeof source[key] === "boolean") (result as Record<string, unknown>)[key] = source[key];
  }
  if (typeof source.customNotes === "string") result.customNotes = source.customNotes.trim().slice(0, 2000);
  if (!result.includeCustomNotes) result.customNotes = "";
  return result;
}

function joinCustomerList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "quoted work";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export function groupCustomerQuoteLines(bundle: { lines: Array<Pick<CustomerQuoteBundle["lines"][number], "itemName" | "itemType" | "lineTotalCentsIncGst">>; calculation: Pick<CustomerQuoteBundle["calculation"], "totalCentsIncGst"> }): CustomerQuoteGroup[] {
  let works = 0;
  let disposal = 0;
  let additional = 0;
  let hasMaterials = false;
  let hasLabour = false;
  let hasEquipment = false;
  let hasCombinedSupplyInstall = false;
  for (const line of bundle.lines) {
    const total = Number(line.lineTotalCentsIncGst);
    if (!Number.isSafeInteger(total)) throw new Error("Customer quote contains an invalid saved line total");
    if (line.itemType === "disposal") disposal += total;
    else if (["material", "labour", "equipment"].includes(line.itemType)) {
      works += total;
      if (line.itemType === "material") {
        hasMaterials = true;
        if (/\bsupply\s*(?:and|&)\s*install(?:ation)?\b/i.test(line.itemName)) hasCombinedSupplyInstall = true;
      }
      if (line.itemType === "labour") hasLabour = true;
      if (line.itemType === "equipment") hasEquipment = true;
    } else additional += total;
  }
  const groupedTotal = works + disposal + additional;
  if (groupedTotal !== Number(bundle.calculation.totalCentsIncGst)) throw new Error("Customer quote grouping does not match the immutable saved total");
  const groups: CustomerQuoteGroup[] = [];
  if (works > 0) {
    const included = [hasMaterials ? "approved materials" : null, hasLabour || hasCombinedSupplyInstall ? "installation" : null, hasEquipment ? "approved equipment" : null].filter((item): item is string => Boolean(item));
    const title = (hasMaterials && hasLabour) || hasCombinedSupplyInstall ? "Paving works - supply & installation" : hasMaterials ? "Paving materials" : hasLabour ? "Paving installation" : "Paving works";
    groups.push({ key: "works", title, description: `Includes ${joinCustomerList(included)} for the quoted scope.`, totalCentsIncGst: works });
  }
  if (disposal > 0) groups.push({ key: "disposal", title: "Removal & waste disposal", description: "Approved disposal allowance for material removed as part of the quoted works.", totalCentsIncGst: disposal });
  if (additional > 0) groups.push({ key: "additional", title: "Additional quoted works", description: "Other approved charges included in this quote.", totalCentsIncGst: additional });
  return groups;
}

export function customerQuoteTaxLabel(bundle: { calculation: { gstCents: number } }): string {
  return bundle.calculation.gstCents > 0 ? "inc GST" : "GST not charged";
}

function formatCents(value: number): string {
  if (!Number.isSafeInteger(value)) throw new Error("Customer quote contains an invalid saved money value");
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(value / 100);
}
function cleanPdfText(value: unknown): string { return String(value ?? "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2022/g, "-").replace(/[^\x20-\x7e\u00b2\u00b3]/g, "?").replace(/\s+/g, " ").trim(); }
function escapePdfText(value: string): string { return cleanPdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/\u00b2/g, "\\262").replace(/\u00b3/g, "\\263"); }
function wrapText(value: string, maxChars: number): string[] { const text = cleanPdfText(value); if (!text) return []; const words = text.split(" "); const lines: string[] = []; let current = ""; for (const word of words) { if (!current) current = word; else if (`${current} ${word}`.length <= maxChars) current += ` ${word}`; else { lines.push(current); current = word; } } if (current) lines.push(current); return lines; }

class PdfLayout {
  readonly pages: string[][] = [[]];
  private pageIndex = 0;
  private y = 790;
  private ensureSpace(height: number): void { if (this.y - height >= 60) return; this.pages.push([]); this.pageIndex += 1; this.y = 790; }
  text(value: string, options: { size?: number; bold?: boolean; x?: number; leading?: number; maxChars?: number } = {}): void { const size = options.size ?? 10; const leading = options.leading ?? Math.max(13, Math.ceil(size * 1.35)); const x = options.x ?? 50; const maxChars = options.maxChars ?? Math.max(30, Math.floor((545 - x) / (size * 0.52))); for (const line of wrapText(value, maxChars)) { this.ensureSpace(leading); const font = options.bold ? "F2" : "F1"; this.pages[this.pageIndex].push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${this.y} Tm (${escapePdfText(line)}) Tj ET`); this.y -= leading; } }
  spacer(height = 8): void { this.ensureSpace(height); this.y -= height; }
  rule(): void { this.ensureSpace(10); this.pages[this.pageIndex].push(`0.75 w 0.82 G 50 ${this.y} m 545 ${this.y} l S`); this.y -= 10; }
  row(label: string, value: string, bold = false): void { this.ensureSpace(18); const font = bold ? "F2" : "F1"; const size = bold ? 12 : 10; this.pages[this.pageIndex].push(`BT /${font} ${size} Tf 1 0 0 1 330 ${this.y} Tm (${escapePdfText(label)}) Tj ET`); this.pages[this.pageIndex].push(`BT /${font} ${size} Tf 1 0 0 1 455 ${this.y} Tm (${escapePdfText(value)}) Tj ET`); this.y -= bold ? 19 : 16; }
}
function address(parts: Array<string | null | undefined>): string { return parts.map((part) => cleanPdfText(part)).filter(Boolean).join(", "); }
function quoteLabel(value: number | string): string { const numeric = Number(value); return Number.isFinite(numeric) ? `Q-${String(Math.trunc(numeric)).padStart(4, "0")}` : `Q-${cleanPdfText(value)}`; }
function buildPdfObjects(pageStreams: string[]): string[] { const objects: string[] = []; const pageIds = pageStreams.map((_, index) => 5 + index * 2); objects.push("<< /Type /Catalog /Pages 2 0 R >>"); objects.push(`<< /Type /Pages /Count ${pageStreams.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`); objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); pageStreams.forEach((stream, index) => { const pageId = 5 + index * 2; const contentId = pageId + 1; objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`); objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`); }); return objects; }
function serializePdf(objects: string[]): Uint8Array { let output = "%PDF-1.4\n"; const offsets: number[] = [0]; for (let index = 0; index < objects.length; index += 1) { offsets.push(output.length); output += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`; } const xrefOffset = output.length; output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`; for (let index = 1; index <= objects.length; index += 1) output += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`; output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`; return new TextEncoder().encode(output); }

function visualDescription(visual: CustomerQuoteVisual): string[] {
  if (!visual?.visualSpec) return [];
  const spec = visual.visualSpec;
  const lines: string[] = [];
  const product = cleanPdfText(spec.product);
  const size = cleanPdfText(spec.size);
  const main = cleanPdfText(spec.mainColour);
  const pattern = cleanPdfText(spec.pattern);
  if (product || size || main || pattern) lines.push([product, size, main, pattern].filter(Boolean).join(" | "));
  const border = spec.border && typeof spec.border === "object" ? spec.border as Record<string, unknown> : null;
  if (border?.enabled === true) lines.push(`Border: ${cleanPdfText(border.colour)} | ${cleanPdfText(border.courses)} course(s) | ${cleanPdfText(border.position)}`);
  return lines;
}

export function renderCustomerQuotePdf(bundle: CustomerQuoteBundle): Uint8Array {
  if (bundle.schemaVersion !== 1) throw new Error("Unsupported customer quote bundle version");
  const groups = groupCustomerQuoteLines(bundle);
  const p = customerQuotePresentation(bundle);
  const layout = new PdfLayout();
  const brand = bundle.branding ?? {};
  const displayName = cleanPdfText(brand.displayName || bundle.business.displayName || brand.legalName || bundle.business.legalName || "MakQuote Paving");
  const legalName = brand.legalName ?? bundle.business.legalName;
  const abn = brand.abn ?? bundle.business.abn;
  const phone = brand.contactPhone ?? bundle.business.contactPhone;
  const email = brand.contactEmail ?? bundle.business.contactEmail;

  layout.text(displayName, { size: 20, bold: true, leading: 26 });
  if (brand.tagline) layout.text(brand.tagline, { size: 9 });
  const businessAddress = address([bundle.business.addressLine1, bundle.business.addressLine2, bundle.business.suburb, bundle.business.state, bundle.business.postcode]);
  if (legalName && legalName !== displayName) layout.text(legalName, { size: 9 });
  if (abn) layout.text(`ABN ${abn}`, { size: 9 });
  if (businessAddress) layout.text(businessAddress, { size: 9 });
  if (phone || email) layout.text([phone, email].filter(Boolean).join(" | "), { size: 9 });
  layout.spacer(8); layout.rule();
  layout.text(`QUOTE ${quoteLabel(bundle.quote.quoteNumber)}`, { size: 16, bold: true, leading: 22 });
  layout.text(`Version ${bundle.quote.versionNumber}`, { size: 9 });

  if (p.includeProjectDetails) {
    layout.spacer(8); layout.text("Prepared for", { size: 9, bold: true }); layout.text(bundle.customer.displayName, { size: 12, bold: true });
    if (bundle.customer.email || bundle.customer.phone) layout.text([bundle.customer.email, bundle.customer.phone].filter(Boolean).join(" | "), { size: 9 });
    layout.spacer(7); layout.text("Job", { size: 9, bold: true }); layout.text(bundle.job.label, { size: 11, bold: true });
    const jobAddress = address([bundle.job.addressLine1, bundle.job.suburb, bundle.job.state, bundle.job.postcode]); if (jobAddress) layout.text(jobAddress, { size: 9 });
  }
  if (p.includeSelectedProducts && bundle.visual) { layout.spacer(10); layout.text("Selected paving", { size: 11, bold: true }); for (const line of visualDescription(bundle.visual)) layout.text(line, { size: 9, leading: 13 }); }
  if (p.includeHeroImage && bundle.visual) { layout.spacer(8); layout.text("Approved Paver Makeover concept is attached to this immutable quote version.", { size: 9, bold: true }); if (bundle.visual.disclaimer) layout.text(bundle.visual.disclaimer, { size: 8, leading: 12 }); }
  if (p.includeScope) { layout.spacer(12); layout.text("Scope of works", { size: 12, bold: true }); layout.text(bundle.document.customerMessage, { size: 10, leading: 15 }); }
  if (p.includeInclusions) { layout.spacer(12); layout.text("Quoted works", { size: 12, bold: true }); for (const group of groups) { layout.spacer(4); layout.text(`${group.title}  ${formatCents(group.totalCentsIncGst)} ${customerQuoteTaxLabel(bundle)}`, { size: 10, bold: true, leading: 15 }); layout.text(group.description, { size: 9, leading: 13 }); } }

  layout.spacer(12); layout.rule();
  if (p.includeQuoteSummary && p.showSubtotalExGst) layout.row("Subtotal ex GST", formatCents(Number(bundle.calculation.subtotalCentsExGst)));
  if (p.includeQuoteSummary && p.showGst) layout.row("GST", formatCents(Number(bundle.calculation.gstCents)));
  layout.row("Total", formatCents(Number(bundle.calculation.totalCentsIncGst)), true);
  if (p.includeQuoteSummary && p.showDepositAndBalance && Number(bundle.calculation.depositCentsIncGst) > 0) {
    const deposit = Number(bundle.calculation.depositCentsIncGst);
    const total = Number(bundle.calculation.totalCentsIncGst);
    layout.row("Deposit", formatCents(deposit)); layout.row("Balance", formatCents(total - deposit));
  }

  if (p.includeExclusions && Array.isArray(bundle.document.assumptions) && bundle.document.assumptions.length > 0) { layout.spacer(12); layout.text("Assumptions", { size: 11, bold: true }); for (const item of bundle.document.assumptions) layout.text(`- ${item}`, { size: 9, leading: 13, x: 60 }); }
  if (p.includeExclusions && Array.isArray(bundle.document.exclusions) && bundle.document.exclusions.length > 0) { layout.spacer(10); layout.text("Exclusions", { size: 11, bold: true }); for (const item of bundle.document.exclusions) layout.text(`- ${item}`, { size: 9, leading: 13, x: 60 }); }
  if (p.includeCustomNotes && p.customNotes) { layout.spacer(10); layout.text("Note", { size: 11, bold: true }); layout.text(p.customNotes, { size: 9, leading: 13 }); }
  if (p.includeTerms) { layout.spacer(12); layout.rule(); if (bundle.document.validUntil) layout.text(`Valid until: ${bundle.document.validUntil}`, { size: 9 }); if (bundle.document.paymentTerms) layout.text(`Payment terms: ${bundle.document.paymentTerms}`, { size: 9, leading: 13 }); }
  layout.spacer(8); layout.text(`Immutable quote version: ${bundle.quote.versionId}`, { size: 7 }); layout.text(`Pricing snapshot: ${bundle.calculation.inputHash}`, { size: 7 });

  const streams = layout.pages.map((commands, index) => [...commands, `BT /F1 7 Tf 1 0 0 1 50 30 Tm (${escapePdfText(`${quoteLabel(bundle.quote.quoteNumber)} | Page ${index + 1} of ${layout.pages.length}`)}) Tj ET`].join("\n"));
  return serializePdf(buildPdfObjects(streams));
}
