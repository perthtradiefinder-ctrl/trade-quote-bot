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
  customer: {
    id: string;
    displayName: string;
    email?: string | null;
    phone?: string | null;
  };
  job: {
    id: string;
    label: string;
    description?: string | null;
    addressLine1?: string | null;
    suburb?: string | null;
    state?: string | null;
    postcode?: string | null;
  };
  quote: {
    id: string;
    quoteNumber: number | string;
    status: string;
    versionId: string;
    versionNumber: number;
    createdAt: string;
  };
  document: {
    customerMessage: string;
    assumptions: string[];
    exclusions: string[];
    confirmationItems?: string[];
    paymentTerms?: string | null;
    validUntil?: string | null;
  };
  calculation: {
    engineVersion: string;
    inputHash: string;
    subtotalCentsExGst: number;
    gstCents: number;
    totalCentsIncGst: number;
    depositCentsIncGst: number;
  };
  lines: Array<{
    lineNumber: number;
    itemCode: string;
    itemName: string;
    itemType: string;
    unitCode: string;
    quantity: string;
    priceBookVersionNumber: number;
    lineSellCentsExGst: number;
    gstCents: number;
    lineTotalCentsIncGst: number;
  }>;
  pdf?: {
    id: string;
    bucketId: string;
    objectPath: string;
    sha256Checksum: string;
    byteSize: number;
    createdAt: string;
  } | null;
};

export type CustomerQuoteGroup = {
  key: "works" | "disposal" | "additional";
  title: string;
  description: string;
  totalCentsIncGst: number;
};

export function groupCustomerQuoteLines(bundle: Pick<CustomerQuoteBundle, "lines" | "calculation">): CustomerQuoteGroup[] {
  let works = 0;
  let disposal = 0;
  let additional = 0;

  for (const line of bundle.lines) {
    const total = Number(line.lineTotalCentsIncGst);
    if (!Number.isSafeInteger(total)) throw new Error("Customer quote contains an invalid saved line total");
    if (line.itemType === "disposal") disposal += total;
    else if (["material", "labour", "equipment"].includes(line.itemType)) works += total;
    else additional += total;
  }

  const groupedTotal = works + disposal + additional;
  if (groupedTotal !== Number(bundle.calculation.totalCentsIncGst)) {
    throw new Error("Customer quote grouping does not match the immutable saved total");
  }

  const groups: CustomerQuoteGroup[] = [];
  if (works > 0) groups.push({
    key: "works",
    title: "Paving works - supply, preparation & installation",
    description: "Includes approved paving materials, base and bedding preparation, installation labour, compaction equipment and edge haunching required for the quoted scope.",
    totalCentsIncGst: works,
  });
  if (disposal > 0) groups.push({
    key: "disposal",
    title: "Removal & waste disposal",
    description: "Approved disposal allowance for material removed as part of the quoted works.",
    totalCentsIncGst: disposal,
  });
  if (additional > 0) groups.push({
    key: "additional",
    title: "Additional quoted works",
    description: "Other approved charges included in this quote.",
    totalCentsIncGst: additional,
  });
  return groups;
}

function formatCents(value: number): string {
  if (!Number.isSafeInteger(value)) throw new Error("Customer quote contains an invalid saved money value");
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(value / 100);
}

function cleanPdfText(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\x7e]/g, "?")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfText(value: string): string {
  return cleanPdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapText(value: string, maxChars: number): string[] {
  const text = cleanPdfText(value);
  if (!text) return [];
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if (`${current} ${word}`.length <= maxChars) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfLayout {
  readonly pages: string[][] = [[]];
  private pageIndex = 0;
  private y = 790;

  private ensureSpace(height: number): void {
    if (this.y - height >= 60) return;
    this.pages.push([]);
    this.pageIndex += 1;
    this.y = 790;
  }

  text(value: string, options: { size?: number; bold?: boolean; x?: number; leading?: number; maxChars?: number } = {}): void {
    const size = options.size ?? 10;
    const leading = options.leading ?? Math.max(13, Math.ceil(size * 1.35));
    const x = options.x ?? 50;
    const maxChars = options.maxChars ?? Math.max(30, Math.floor((545 - x) / (size * 0.52)));
    const lines = wrapText(value, maxChars);
    for (const line of lines) {
      this.ensureSpace(leading);
      const font = options.bold ? "F2" : "F1";
      this.pages[this.pageIndex].push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${this.y} Tm (${escapePdfText(line)}) Tj ET`);
      this.y -= leading;
    }
  }

  spacer(height = 8): void {
    this.ensureSpace(height);
    this.y -= height;
  }

  rule(): void {
    this.ensureSpace(10);
    this.pages[this.pageIndex].push(`0.75 w 0.82 G 50 ${this.y} m 545 ${this.y} l S`);
    this.y -= 10;
  }

  row(label: string, value: string, bold = false): void {
    this.ensureSpace(18);
    const font = bold ? "F2" : "F1";
    const size = bold ? 12 : 10;
    this.pages[this.pageIndex].push(`BT /${font} ${size} Tf 1 0 0 1 330 ${this.y} Tm (${escapePdfText(label)}) Tj ET`);
    this.pages[this.pageIndex].push(`BT /${font} ${size} Tf 1 0 0 1 455 ${this.y} Tm (${escapePdfText(value)}) Tj ET`);
    this.y -= bold ? 19 : 16;
  }
}

function address(parts: Array<string | null | undefined>): string {
  return parts.map((part) => cleanPdfText(part)).filter(Boolean).join(", ");
}

function quoteLabel(value: number | string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `Q-${String(Math.trunc(numeric)).padStart(4, "0")}` : `Q-${cleanPdfText(value)}`;
}

function buildPdfObjects(pageStreams: string[]): string[] {
  const objects: string[] = [];
  const pageIds = pageStreams.map((_, index) => 5 + index * 2);
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Count ${pageStreams.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  pageStreams.forEach((stream, index) => {
    const pageId = 5 + index * 2;
    const contentId = pageId + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  return objects;
}

function serializePdf(objects: string[]): Uint8Array {
  let output = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(output.length);
    output += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = output.length;
  output += `xref\n0 ${objects.length + 1}\n`;
  output += "0000000000 65535 f \n";
  for (let index = 1; index <= objects.length; index += 1) {
    output += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(output);
}

export function renderCustomerQuotePdf(bundle: CustomerQuoteBundle): Uint8Array {
  if (bundle.schemaVersion !== 1) throw new Error("Unsupported customer quote bundle version");
  const groups = groupCustomerQuoteLines(bundle);
  const layout = new PdfLayout();

  layout.text(bundle.business.displayName || bundle.business.legalName || "QuickQuote", { size: 20, bold: true, leading: 26 });
  const businessAddress = address([bundle.business.addressLine1, bundle.business.addressLine2, bundle.business.suburb, bundle.business.state, bundle.business.postcode]);
  if (bundle.business.legalName && bundle.business.legalName !== bundle.business.displayName) layout.text(bundle.business.legalName, { size: 9 });
  if (bundle.business.abn) layout.text(`ABN ${bundle.business.abn}`, { size: 9 });
  if (businessAddress) layout.text(businessAddress, { size: 9 });
  if (bundle.business.contactPhone || bundle.business.contactEmail) layout.text([bundle.business.contactPhone, bundle.business.contactEmail].filter(Boolean).join(" | "), { size: 9 });
  layout.spacer(8);
  layout.rule();

  layout.text(`QUOTE ${quoteLabel(bundle.quote.quoteNumber)}`, { size: 16, bold: true, leading: 22 });
  layout.text(`Version ${bundle.quote.versionNumber}`, { size: 9 });
  layout.spacer(8);
  layout.text("Prepared for", { size: 9, bold: true });
  layout.text(bundle.customer.displayName, { size: 12, bold: true });
  if (bundle.customer.email || bundle.customer.phone) layout.text([bundle.customer.email, bundle.customer.phone].filter(Boolean).join(" | "), { size: 9 });
  layout.spacer(7);
  layout.text("Job", { size: 9, bold: true });
  layout.text(bundle.job.label, { size: 11, bold: true });
  const jobAddress = address([bundle.job.addressLine1, bundle.job.suburb, bundle.job.state, bundle.job.postcode]);
  if (jobAddress) layout.text(jobAddress, { size: 9 });

  layout.spacer(12);
  layout.text("Scope of works", { size: 12, bold: true });
  layout.text(bundle.document.customerMessage, { size: 10, leading: 15 });

  layout.spacer(12);
  layout.text("Quoted works", { size: 12, bold: true });
  for (const group of groups) {
    layout.spacer(4);
    layout.text(`${group.title}  ${formatCents(group.totalCentsIncGst)}`, { size: 10, bold: true, leading: 15 });
    layout.text(group.description, { size: 9, leading: 13 });
  }

  layout.spacer(12);
  layout.rule();
  layout.row("Subtotal ex GST", formatCents(Number(bundle.calculation.subtotalCentsExGst)));
  layout.row("GST", formatCents(Number(bundle.calculation.gstCents)));
  layout.row("Total", formatCents(Number(bundle.calculation.totalCentsIncGst)), true);
  if (Number(bundle.calculation.depositCentsIncGst) > 0) layout.row("Deposit", formatCents(Number(bundle.calculation.depositCentsIncGst)));

  if (Array.isArray(bundle.document.assumptions) && bundle.document.assumptions.length > 0) {
    layout.spacer(12);
    layout.text("Assumptions", { size: 11, bold: true });
    for (const item of bundle.document.assumptions) layout.text(`- ${item}`, { size: 9, leading: 13, x: 60 });
  }
  if (Array.isArray(bundle.document.exclusions) && bundle.document.exclusions.length > 0) {
    layout.spacer(10);
    layout.text("Exclusions", { size: 11, bold: true });
    for (const item of bundle.document.exclusions) layout.text(`- ${item}`, { size: 9, leading: 13, x: 60 });
  }

  layout.spacer(12);
  layout.rule();
  if (bundle.document.validUntil) layout.text(`Valid until: ${bundle.document.validUntil}`, { size: 9 });
  if (bundle.document.paymentTerms) layout.text(`Payment terms: ${bundle.document.paymentTerms}`, { size: 9, leading: 13 });
  layout.spacer(8);
  layout.text(`Immutable quote version: ${bundle.quote.versionId}`, { size: 7 });
  layout.text(`Pricing snapshot: ${bundle.calculation.inputHash}`, { size: 7 });

  const streams = layout.pages.map((commands, index) => [
    ...commands,
    `BT /F1 7 Tf 1 0 0 1 50 30 Tm (${escapePdfText(`${quoteLabel(bundle.quote.quoteNumber)} | Page ${index + 1} of ${layout.pages.length}`)}) Tj ET`,
  ].join("\n"));
  return serializePdf(buildPdfObjects(streams));
}
