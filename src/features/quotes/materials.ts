export type MaterialSupplyMethod = "business" | "customer" | "included" | "not_required";

export type MaterialRequirement = {
  required: boolean;
  supplyMethod: MaterialSupplyMethod;
  itemId: string;
};

export function materialRequirementReady(requirement: MaterialRequirement): boolean {
  if (!requirement.required) return true;
  if (requirement.supplyMethod !== "business") return true;
  return Boolean(requirement.itemId.trim());
}

export function shouldPriceMaterial(supplyMethod: MaterialSupplyMethod): boolean {
  return supplyMethod === "business";
}

export function materialSupplyLabel(supplyMethod: MaterialSupplyMethod): string {
  switch (supplyMethod) {
    case "business": return "Business supplied";
    case "customer": return "Customer supplied";
    case "included": return "Included / no separate material charge";
    case "not_required": return "Excluded / not required";
  }
}

export function percentToBasisPoints(value: string, name = "Waste"): number {
  const match = /^(0|[1-9][0-9]?|100)(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error(`${name} must be from 0 to 100 with at most two decimal places`);
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0") || "0");
  if (whole === 100 && fraction !== 0) throw new Error(`${name} cannot exceed 100%`);
  return whole * 100 + fraction;
}

export function inferPaverSupplyMethod(text: string): MaterialSupplyMethod | null {
  const normalized = text.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return null;

  const customerSupplyPatterns = [
    /customer\s+(?:is\s+)?suppl(?:y|ies|ying|ied)\b[^.\n]{0,80}\bpavers?\b/,
    /pavers?\b[^.\n]{0,80}\bsuppl(?:y|ies|ying|ied)\s+by\s+(?:the\s+)?customer\b/,
    /customer[- ]supplied\s+pavers?\b/,
  ];
  return customerSupplyPatterns.some((pattern) => pattern.test(normalized)) ? "customer" : null;
}

export function inferExplicitWastePercent(text: string): string | null {
  const normalized = text.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return null;

  const afterNumber = normalized.match(/\b(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|percent)\s+(?:paver\s+)?(?:waste|wastage)\b/);
  const afterWaste = normalized.match(/\b(?:waste|wastage)\b[^\d]{0,12}(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|percent)\b/);
  const candidate = afterNumber?.[1] ?? afterWaste?.[1] ?? null;
  if (candidate === null) return null;

  try {
    percentToBasisPoints(candidate, "Waste");
    return candidate;
  } catch {
    return null;
  }
}
