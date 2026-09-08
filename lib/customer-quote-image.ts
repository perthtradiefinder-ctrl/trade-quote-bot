import { groupCustomerQuoteLines, type CustomerQuoteBundle } from "./customer-quote-pdf.ts";

export type CustomerQuoteImage = {
  svg: string;
  width: number;
  height: number;
};

function cleanText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function escapeXml(value: unknown): string {
  return cleanText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatCents(value: number): string {
  if (!Number.isSafeInteger(value)) throw new Error("Customer quote contains an invalid saved money value");
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(value / 100);
}

function quoteLabel(value: number | string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? `Q-${String(Math.trunc(numeric)).padStart(4, "0")}`
    : `Q-${cleanText(value)}`;
}

function wrapText(value: unknown, maxChars: number): string[] {
  const text = cleanText(value);
  if (!text) return [];
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars || !current) current = next;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function address(parts: Array<string | null | undefined>): string {
  return parts.map(cleanText).filter(Boolean).join(", ");
}

export function renderCustomerQuoteSvg(bundle: CustomerQuoteBundle): CustomerQuoteImage {
  if (bundle.schemaVersion !== 1) throw new Error("Unsupported customer quote bundle version");
  const groups = groupCustomerQuoteLines(bundle);
  const width = 1240;
  const padding = 80;
  const right = width - padding;
  let y = 88;
  const parts: string[] = [];

  const text = (value: unknown, options: { size?: number; weight?: number; fill?: string; x?: number; lineHeight?: number; maxChars?: number } = {}) => {
    const size = options.size ?? 26;
    const weight = options.weight ?? 400;
    const fill = options.fill ?? "#0f172a";
    const x = options.x ?? padding;
    const lineHeight = options.lineHeight ?? Math.ceil(size * 1.35);
    const maxChars = options.maxChars ?? 76;
    const lines = wrapText(value, maxChars);
    for (const line of lines) {
      parts.push(`<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${escapeXml(line)}</text>`);
      y += lineHeight;
    }
  };

  const spacer = (amount: number) => { y += amount; };
  const rule = () => {
    parts.push(`<line x1="${padding}" y1="${y}" x2="${right}" y2="${y}" stroke="#cbd5e1" stroke-width="2"/>`);
    y += 26;
  };
  const row = (label: string, value: string, strong = false) => {
    const size = strong ? 30 : 25;
    const weight = strong ? 700 : 500;
    parts.push(`<text x="${width - 520}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="#475569">${escapeXml(label)}</text>`);
    parts.push(`<text x="${right}" y="${y}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="#0f172a">${escapeXml(value)}</text>`);
    y += strong ? 44 : 38;
  };

  text(bundle.business.displayName || bundle.business.legalName || "QuickQuote", { size: 48, weight: 700, lineHeight: 58, maxChars: 40 });
  if (bundle.business.legalName && bundle.business.legalName !== bundle.business.displayName) text(bundle.business.legalName, { size: 22, fill: "#475569" });
  if (bundle.business.abn) text(`ABN ${bundle.business.abn}`, { size: 22, fill: "#475569" });
  const businessAddress = address([bundle.business.addressLine1, bundle.business.addressLine2, bundle.business.suburb, bundle.business.state, bundle.business.postcode]);
  if (businessAddress) text(businessAddress, { size: 22, fill: "#475569" });
  if (bundle.business.contactPhone || bundle.business.contactEmail) text([bundle.business.contactPhone, bundle.business.contactEmail].filter(Boolean).join(" | "), { size: 22, fill: "#475569" });
  spacer(14);
  rule();

  text(`QUOTE ${quoteLabel(bundle.quote.quoteNumber)}`, { size: 38, weight: 700, lineHeight: 48 });
  text(`Version ${bundle.quote.versionNumber}`, { size: 21, fill: "#64748b" });
  spacer(18);

  text("Prepared for", { size: 20, weight: 700, fill: "#64748b" });
  text(bundle.customer.displayName, { size: 31, weight: 700, lineHeight: 40 });
  if (bundle.customer.email || bundle.customer.phone) text([bundle.customer.email, bundle.customer.phone].filter(Boolean).join(" | "), { size: 22, fill: "#475569" });
  spacer(16);
  text("Job", { size: 20, weight: 700, fill: "#64748b" });
  text(bundle.job.label, { size: 28, weight: 700, lineHeight: 38 });
  const jobAddress = address([bundle.job.addressLine1, bundle.job.suburb, bundle.job.state, bundle.job.postcode]);
  if (jobAddress) text(jobAddress, { size: 22, fill: "#475569" });

  spacer(30);
  text("Scope of works", { size: 28, weight: 700, lineHeight: 38 });
  text(bundle.document.customerMessage, { size: 24, fill: "#334155", lineHeight: 34, maxChars: 78 });

  spacer(30);
  text("Quoted works", { size: 28, weight: 700, lineHeight: 38 });
  for (const group of groups) {
    spacer(12);
    parts.push(`<text x="${padding}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" fill="#0f172a">${escapeXml(group.title)}</text>`);
    parts.push(`<text x="${right}" y="${y}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" fill="#0f172a">${escapeXml(formatCents(group.totalCentsIncGst))}</text>`);
    y += 36;
    text(group.description, { size: 21, fill: "#64748b", lineHeight: 30, maxChars: 84 });
  }

  spacer(28);
  rule();
  row("Subtotal ex GST", formatCents(Number(bundle.calculation.subtotalCentsExGst)));
  row("GST", formatCents(Number(bundle.calculation.gstCents)));
  row("Total", formatCents(Number(bundle.calculation.totalCentsIncGst)), true);
  if (Number(bundle.calculation.depositCentsIncGst) > 0) row("Deposit", formatCents(Number(bundle.calculation.depositCentsIncGst)));

  if (Array.isArray(bundle.document.assumptions) && bundle.document.assumptions.length > 0) {
    spacer(24);
    text("Assumptions", { size: 26, weight: 700, lineHeight: 36 });
    for (const item of bundle.document.assumptions) text(`• ${item}`, { size: 21, fill: "#475569", x: padding + 10, lineHeight: 30, maxChars: 82 });
  }

  if (Array.isArray(bundle.document.exclusions) && bundle.document.exclusions.length > 0) {
    spacer(22);
    text("Exclusions", { size: 26, weight: 700, lineHeight: 36 });
    for (const item of bundle.document.exclusions) text(`• ${item}`, { size: 21, fill: "#475569", x: padding + 10, lineHeight: 30, maxChars: 82 });
  }

  spacer(28);
  rule();
  if (bundle.document.validUntil) text(`Valid until: ${bundle.document.validUntil}`, { size: 20, fill: "#475569" });
  if (bundle.document.paymentTerms) text(`Payment terms: ${bundle.document.paymentTerms}`, { size: 20, fill: "#475569", lineHeight: 29, maxChars: 82 });
  spacer(16);
  text(`Saved quote version: ${bundle.quote.versionId}`, { size: 16, fill: "#94a3b8", lineHeight: 23, maxChars: 100 });
  text(`Pricing snapshot: ${bundle.calculation.inputHash}`, { size: 16, fill: "#94a3b8", lineHeight: 23, maxChars: 100 });

  const height = Math.max(1754, y + 76);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#ffffff"/>${parts.join("")}</svg>`;
  return { svg, width, height };
}
