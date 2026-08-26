import type { PriceBookItem } from "../../lib/types";

export type MaterialKind = "paver" | "base" | "bedding" | "edging";
export type MaterialMatchConfidence = "exact" | "strong" | "none";

export type ApprovedMaterialMatch = {
  itemId: string | null;
  confidence: MaterialMatchConfidence;
  target: string;
  matchedName: string | null;
  closestName: string | null;
  reason: string;
};

export type SupplierPriceReference = {
  perSquareMetreIncGst: number | null;
  perPackIncGst: number | null;
  cartageExcluded: boolean;
};

const GENERIC_TOKENS = new Set([
  "material",
  "materials",
  "paver",
  "pavers",
  "paving",
  "for",
  "the",
  "and",
  "of",
  "mm",
  "m2",
  "sqm",
]);

function canonical(value: string): string {
  return value
    .toLowerCase()
    .replace(/m²/g, "m2")
    .replace(/cracker\s*dust/g, "crackerdust")
    .replace(/road\s*base/g, "roadbase")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(value: string): string[] {
  return canonical(value)
    .split(" ")
    .filter((token) => token && !GENERIC_TOKENS.has(token) && !/^\d+$/.test(token));
}

function itemSearchText(item: PriceBookItem): string {
  return [item.item_name, item.item_code, item.supplier_name ?? ""].join(" ");
}

function scoreCandidate(target: string, item: PriceBookItem): { score: number; exact: boolean } {
  const targetCanonical = canonical(target);
  const itemCanonical = canonical(item.item_name);
  if (targetCanonical && targetCanonical === itemCanonical) return { score: 100, exact: true };

  const targetTokens = significantTokens(target);
  const itemTokens = new Set(significantTokens(itemSearchText(item)));
  if (targetTokens.length === 0) return { score: 0, exact: false };

  const matched = targetTokens.filter((token) => itemTokens.has(token));
  const coverage = matched.length / targetTokens.length;
  const precision = matched.length / Math.max(itemTokens.size, 1);
  const score = Math.round((coverage * 80) + (precision * 20));
  return { score, exact: false };
}

export function findApprovedMaterialMatch(items: PriceBookItem[], target: string, kind: MaterialKind): ApprovedMaterialMatch {
  const cleanTarget = target.trim();
  if (!cleanTarget || /^(pavers?|base material|bedding material|edging)$/i.test(cleanTarget)) {
    return { itemId: null, confidence: "none", target: cleanTarget, matchedName: null, closestName: null, reason: "No specific material name was supplied." };
  }

  const ranked = items
    .map((item) => ({ item, ...scoreCandidate(cleanTarget, item) }))
    .sort((left, right) => right.score - left.score || left.item.item_name.localeCompare(right.item.item_name));
  const best = ranked[0];
  if (!best || best.score === 0) {
    return { itemId: null, confidence: "none", target: cleanTarget, matchedName: null, closestName: null, reason: `No approved ${kind} item matched the confirmed job description.` };
  }

  if (best.exact) {
    return { itemId: best.item.id, confidence: "exact", target: cleanTarget, matchedName: best.item.item_name, closestName: best.item.item_name, reason: "Exact approved price-book name match." };
  }

  // Auto-select only when most of the supplied material description is represented
  // by one approved item. A one-word overlap such as "yellow sand" -> "brickies sand"
  // is intentionally not enough to price automatically.
  const targetTokenCount = significantTokens(cleanTarget).length;
  const safeStrongMatch = targetTokenCount >= 1 && best.score >= 75;
  if (safeStrongMatch) {
    return { itemId: best.item.id, confidence: "strong", target: cleanTarget, matchedName: best.item.item_name, closestName: best.item.item_name, reason: "High-confidence approved price-book match." };
  }

  return {
    itemId: null,
    confidence: "none",
    target: cleanTarget,
    matchedName: null,
    closestName: best.item.item_name,
    reason: "A possible item exists, but the match is not strong enough to select it for pricing automatically.",
  };
}

function cleanPaverCandidate(value: string): string {
  const clauses = value
    .replace(/\bpavers?\b/gi, "")
    .split(/[;|]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const candidate = clauses.at(-1) ?? value;
  return candidate
    .replace(/^paver(?:\s+product)?\s*:\s*/i, "")
    .replace(/^[,.;:\s]+|[,.;:\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferPaverMaterialName(context: string): string {
  const lines = context.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const paverLine = lines.find((line) => /\bpavers?\b/i.test(line) && !/^\s*remove\s+(?:existing\s+)?pavers?/i.test(line));
  if (paverLine) {
    const cleaned = cleanPaverCandidate(paverLine);
    if (cleaned && !/^pavers?$/i.test(cleaned)) return cleaned;
  }

  // Recover a named paver product even when the AI-confirmed context dropped the word
  // "pavers" but retained the product line, e.g. "Flagstone 60 Charcoal Haz".
  const productLine = lines.find((line) => /\b(?:flagstone|pave|paving|stone|brick)\b/i.test(line)
    && !/\b(?:remove|existing|excavat|base|bedding|sand|dust|edging|supplier\s+notes?)\b/i.test(line));
  if (productLine) {
    const cleaned = cleanPaverCandidate(productLine);
    if (cleaned) return cleaned;
  }

  return "Pavers";
}

export function extractSupplierPriceReference(context: string): SupplierPriceReference | null {
  const sqmMatch = context.match(/\$?\s*(\d+(?:\.\d{1,2})?)\s*(?:per\s*(?:sqm|m2|m²)|\/\s*(?:sqm|m2|m²))\b/i);
  const packAfterLabel = context.match(/\bpack\s+price\s*\$?\s*(\d+(?:\.\d{1,2})?)/i);
  const packBeforeLabel = context.match(/\$?\s*(\d+(?:\.\d{1,2})?)\s*(?:per\s+pack|\/\s*pack)\b/i);
  const perSquareMetreIncGst = sqmMatch ? Number(sqmMatch[1]) : null;
  const packValue = packAfterLabel?.[1] ?? packBeforeLabel?.[1] ?? null;
  const perPackIncGst = packValue ? Number(packValue) : null;
  if (perSquareMetreIncGst === null && perPackIncGst === null) return null;
  return {
    perSquareMetreIncGst,
    perPackIncGst,
    cartageExcluded: /(?:exclud(?:e|es|ed|ing)|plus)\s+cartage|cartage\s+(?:excluded|extra|separate)/i.test(context),
  };
}

export function formatSupplierPriceReference(reference: SupplierPriceReference | null): string | null {
  if (!reference) return null;
  const parts: string[] = [];
  if (reference.perSquareMetreIncGst !== null) parts.push(`$${reference.perSquareMetreIncGst.toFixed(2)}/m² inc GST`);
  if (reference.perPackIncGst !== null) parts.push(`$${reference.perPackIncGst.toFixed(2)}/pack inc GST`);
  if (reference.cartageExcluded) parts.push("cartage excluded");
  return parts.join(" · ");
}

export function formatMaterialQuantity(value: string, maxDecimals = 2): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  const fixed = number.toFixed(maxDecimals);
  return fixed.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}
