import type { PriceBookItem } from "../../lib/types";

export type MaterialKind = "paver" | "base" | "bedding" | "edging";
export type MaterialMatchConfidence = "exact" | "strong" | "none";

export type ApprovedMaterialMatch = {
  itemId: string | null;
  confidence: MaterialMatchConfidence;
  target: string;
  requestedTarget: string;
  matchedName: string | null;
  closestName: string | null;
  reason: string;
};

export type SupplierPriceReference = {
  perSquareMetreIncGst: number | null;
  perPackIncGst: number | null;
  cartageExcluded: boolean;
};

const GENERIC_TOKENS = new Set(["material", "materials", "paver", "pavers", "paving", "for", "the", "and", "of", "mm", "m2", "sqm"]);

function canonical(value: string): string {
  return value.toLowerCase().replace(/m²/g, "m2").replace(/cracker\s*dust/g, "crackerdust").replace(/road\s*base/g, "roadbase").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function significantTokens(value: string): string[] {
  return canonical(value).split(" ").filter((token) => token && !GENERIC_TOKENS.has(token) && !/^\d+$/.test(token));
}

function itemSearchText(item: PriceBookItem): string { return [item.item_name, item.item_code, item.supplier_name ?? ""].join(" "); }

function materialSlotTarget(kind: MaterialKind): string {
  switch (kind) {
    case "paver": return "Pavers";
    case "base": return "Base material";
    case "bedding": return "Bedding material";
    case "edging": return "Edging";
  }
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
  return { score: Math.round((coverage * 80) + (precision * 20)), exact: false };
}

function uniqueApprovedPavingBeddingItem(items: PriceBookItem[]): PriceBookItem | null {
  const candidates = items.filter((item) => /\bpaving\s+bedding\b/i.test(item.item_name));
  return candidates.length === 1 ? candidates[0] : null;
}

export function findApprovedMaterialMatch(items: PriceBookItem[], target: string, kind: MaterialKind): ApprovedMaterialMatch {
  const cleanTarget = target.trim();
  if (kind === "bedding" && /^bedding material$/i.test(cleanTarget)) {
    const approvedDefault = uniqueApprovedPavingBeddingItem(items);
    if (approvedDefault) return { itemId: approvedDefault.id, confidence: "strong", target: materialSlotTarget(kind), requestedTarget: cleanTarget, matchedName: approvedDefault.item_name, closestName: approvedDefault.item_name, reason: "The business has one unambiguous approved paving-bedding item. It may be changed by the estimator before pricing." };
  }
  if (!cleanTarget || /^(pavers?|base material|bedding material|edging)$/i.test(cleanTarget)) return { itemId: null, confidence: "none", target: cleanTarget, requestedTarget: cleanTarget, matchedName: null, closestName: null, reason: "No specific material name was supplied." };
  const ranked = items.map((item) => ({ item, ...scoreCandidate(cleanTarget, item) })).sort((left, right) => right.score - left.score || left.item.item_name.localeCompare(right.item.item_name));
  const best = ranked[0];
  if (!best || best.score === 0) return { itemId: null, confidence: "none", target: cleanTarget, requestedTarget: cleanTarget, matchedName: null, closestName: null, reason: `No approved ${kind} item matched the confirmed job description.` };
  if (best.exact) return { itemId: best.item.id, confidence: "exact", target: materialSlotTarget(kind), requestedTarget: cleanTarget, matchedName: best.item.item_name, closestName: best.item.item_name, reason: "Exact approved price-book name match. Estimator may still select another compatible approved item before pricing." };
  const safeStrongMatch = significantTokens(cleanTarget).length >= 1 && best.score >= 75;
  if (safeStrongMatch) return { itemId: best.item.id, confidence: "strong", target: materialSlotTarget(kind), requestedTarget: cleanTarget, matchedName: best.item.item_name, closestName: best.item.item_name, reason: "High-confidence approved price-book match. Estimator may still select another compatible approved item before pricing." };
  return { itemId: null, confidence: "none", target: cleanTarget, requestedTarget: cleanTarget, matchedName: null, closestName: best.item.item_name, reason: "A possible item exists, but the match is not strong enough to select it for pricing automatically." };
}

function cleanPaverCandidate(value: string): string {
  return value.replace(/^\s*paver(?:\s+product)?\s*:\s*/i, "").replace(/\bpavers?\b/gi, "").replace(/^[,.;:\s]+|[,.;:\s]+$/g, "").replace(/\s+/g, " ").trim();
}

function looksLikeRemovalOnly(value: string): boolean {
  return /\b(?:remove|removal|demolish|demolition|lift)\b/i.test(value) && /\b(?:existing|pictured|old)\b/i.test(value);
}

function extractNamedPaverFromLine(line: string): string | null {
  if (looksLikeRemovalOnly(line)) return null;
  const paveRange = line.match(/\b([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,2}\s+pave)\b/i);
  if (paveRange?.[1]) {
    const candidate = cleanPaverCandidate(paveRange[1]);
    if (candidate) return candidate;
  }
  const explicit = line.match(/\b((?:flagstone|easi\s*pave|pave\w*|[a-z][a-z0-9-]*\s+stone)[^;\n]*)/i);
  if (explicit) {
    const candidate = cleanPaverCandidate(explicit[1]).split(/;|\b(?:base|bedding|haunching|edging|remove|removal)\b/i)[0].trim();
    if (candidate && !/^(existing|pictured|existing pictured)$/i.test(candidate)) return candidate;
  }
  if (/\bpavers?\b/i.test(line)) {
    const candidate = cleanPaverCandidate(line).split(/;|\b(?:base|bedding|haunching|edging|remove|removal)\b/i)[0].trim();
    if (candidate && !/^(existing|pictured|existing pictured)$/i.test(candidate)) return candidate;
  }
  return null;
}

export function inferPaverMaterialName(context: string): string {
  const lines = context.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  // Prefer a named replacement product anywhere in confirmed text. This prevents
  // demolition phrases such as "existing pavers pictured" becoming the material to buy.
  for (const line of lines) {
    const named = extractNamedPaverFromLine(line);
    if (named && /\b(?:flagstone|pave|stone|brick)\b/i.test(named)) return named;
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
  return { perSquareMetreIncGst, perPackIncGst, cartageExcluded: /(?:exclud(?:e|es|ed|ing)|plus)\s+cartage|cartage\s+(?:excluded|extra|separate)/i.test(context) };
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
  return number.toFixed(maxDecimals).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}
