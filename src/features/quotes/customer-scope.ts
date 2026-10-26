export type CustomerScopeInput = {
  serviceType: string;
  areaM2: string;
  existingPaversRemovalAreaM2?: string;
  excavationAreaM2?: string;
  excavationDepthMm: string;
  baseDepthMm: string;
  beddingDepthMm: string;
  edgingM: string;
  baseMaterialName: string;
  beddingMaterialName: string;
  paverMaterialName: string;
  paverWasteBasisPoints: number;
  operationalContext: string;
};

export type CustomerScopeDraft = {
  message: string;
  assumptions: string[];
  exclusions: string[];
};

function displayNumber(value: string): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  return number.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

function sentence(value: string): string {
  const trimmed = value.trim().replace(/[.\s]+$/, "");
  return trimmed ? `${trimmed}.` : "";
}

function resolveOptionalScopeArea(value: string | undefined, fullArea: number): number {
  const clean = value?.trim() ?? "";
  if (!clean) return fullArea;
  const parsed = Number(clean);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fullArea;
}

function withPurpose(materialName: string, purpose: "base" | "bedding"): string {
  const clean = materialName.trim().toLowerCase();
  if (!clean) return purpose === "bedding" ? "bedding material" : "base material";
  if (purpose === "bedding" && /\bbedding\b/.test(clean)) return clean;
  if (purpose === "base" && /\bbase\b/.test(clean)) return clean;
  return `${clean} ${purpose}`;
}

function normalizeCourseCount(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value.toLowerCase();
  const words: Record<string, string> = {
    one: "1",
    two: "2",
    three: "3",
    four: "4",
    five: "5",
    six: "6",
    seven: "7",
    eight: "8",
    nine: "9",
  };
  return words[normalized] ?? normalized;
}

function confirmedColourSummary(context: string): string | null {
  const normalized = context.replace(/\s+/g, " ").trim();
  const main = /(?:main(?:\s+paving)?\s+field(?:\s+colour)?|main(?:\s+paving)?\s+colour)\s*[:=-]?\s*([a-z][a-z -]{1,30}?)(?=[,.;]|$)/i.exec(normalized)?.[1]?.trim()
    ?? /(?:main(?:\s+paving)?\s+colour|main\s+field(?:\s+colour)?)\s*[:=-]?\s*([a-z][a-z -]{1,30})/i.exec(normalized)?.[1]?.trim();
  const border = /(?:feature\s+)?border(?:\s+colour)?\s*[:=-]\s*([a-z][a-z -]{1,30}?)(?=[,.;]|$)/i.exec(normalized)?.[1]?.trim()
    ?? /(?:feature\s+)?border(?:\s+colour)?\s+([a-z][a-z -]{1,30}?)(?=\s*[,.;])/i.exec(normalized)?.[1]?.trim()
    ?? /\b([a-z][a-z -]{1,30}?)\s+(?:feature\s+)?border\b/i.exec(normalized)?.[1]?.trim();
  const courses = normalizeCourseCount(
    /(?:feature\s+)?border[^.;]{0,100}?\b([1-9]|one|two|three|four|five|six|seven|eight|nine)\s*course(?:s)?\b/i.exec(normalized)?.[1]
      ?? /\b([1-9]|one|two|three|four|five|six|seven|eight|nine)\s*course(?:s)?\s+(?:wide\s+)?(?:feature\s+)?border\b/i.exec(normalized)?.[1],
  );
  const inset = normalizeCourseCount(
    /positioned\s+([1-9]|one|two|three|four|five|six|seven|eight|nine)\s*course(?:s)?\s+in\b/i.exec(normalized)?.[1]
      ?? /\b([1-9]|one|two|three|four|five|six|seven|eight|nine)\s*course(?:s)?\s+(?:inset|in\b)/i.exec(normalized)?.[1],
  );
  if (!main && !border) return null;
  const detail = [main ? `${main} main field` : null, border ? `${border} border` : null, courses ? `${courses}-course` : null, inset ? `${inset} course${inset === "1" ? "" : "s"} inset` : null].filter(Boolean);
  return detail.join(" · ");
}

function confirmedPatternSummary(context: string): string | null {
  const normalized = context.replace(/\s+/g, " ").trim();
  const supported = "herringbone|basket\\s+weave|stretcher\\s+bond|stack\\s+bond|running\\s+bond";
  const pattern = new RegExp(`\\b(${supported})\\s+(?:laying\\s+)?pattern(?:\\s+confirmed)?\\b`, "i").exec(normalized)?.[1]
    ?? new RegExp(`(?:laying\\s+)?pattern\\s*[:=-]\\s*(${supported})\\b`, "i").exec(normalized)?.[1];
  if (!pattern) return null;
  return pattern.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function buildCustomerScopeDraft(input: CustomerScopeInput): CustomerScopeDraft {
  const parts: string[] = [];
  const area = Number(input.areaM2);
  const removalArea = resolveOptionalScopeArea(input.existingPaversRemovalAreaM2, area);
  const excavationArea = resolveOptionalScopeArea(input.excavationAreaM2, area);
  const excavation = Number(input.excavationDepthMm);
  const base = Number(input.baseDepthMm);
  const bedding = Number(input.beddingDepthMm);
  const edging = Number(input.edgingM);

  if (/remove\s+and\s+replace|remove\s+(?:existing\s+)?pav/i.test(`${input.serviceType}\n${input.operationalContext}`) && Number.isFinite(removalArea) && removalArea > 0) {
    parts.push(`Remove existing paving over approximately ${displayNumber(String(removalArea))} m²`);
  }
  if (Number.isFinite(excavation) && excavation > 0 && Number.isFinite(excavationArea) && excavationArea > 0) parts.push(`Excavate and prepare approximately ${displayNumber(String(excavationArea))} m² to ${displayNumber(input.excavationDepthMm)} mm depth`);
  if (Number.isFinite(base) && base > 0) parts.push(`Install and compact approximately ${displayNumber(input.baseDepthMm)} mm of ${withPurpose(input.baseMaterialName, "base")}`);
  if (Number.isFinite(bedding) && bedding > 0) parts.push(`Install approximately ${displayNumber(input.beddingDepthMm)} mm of ${withPurpose(input.beddingMaterialName, "bedding")}`);

  const paverName = input.paverMaterialName && !/^pavers?$/i.test(input.paverMaterialName) ? input.paverMaterialName : "selected paving";
  if (Number.isFinite(area) && area > 0) {
    const wastePercent = input.paverWasteBasisPoints / 100;
    parts.push(`Supply and install ${paverName} to approximately ${displayNumber(input.areaM2)} m², including a ${displayNumber(String(wastePercent))}% paver waste allowance`);
  }
  if (Number.isFinite(edging) && edging > 0) parts.push(`Haunch approximately ${displayNumber(input.edgingM)} m of exposed paving edge`);

  const accessLine = input.operationalContext.split(/\n+/).find((line) => /access/i.test(line) && /barrow|wheelbarrow|brick\s*barrow|easy|good/i.test(line));
  const colourSummary = confirmedColourSummary(input.operationalContext);
  if (colourSummary) parts.push(`Confirmed paving finish: ${colourSummary}`);
  const patternSummary = confirmedPatternSummary(input.operationalContext);
  if (patternSummary) parts.push(`Confirmed laying pattern: ${patternSummary}`);
  const message = parts.map(sentence).join(" ");

  const assumptions: string[] = [];
  if (Number.isFinite(area) && area > 0) assumptions.push(`Quoted paving quantities are based on a confirmed measured area of ${displayNumber(input.areaM2)} m².`);
  if (Number.isFinite(removalArea) && removalArea > 0 && removalArea !== area) assumptions.push(`Existing-paver removal is limited to the confirmed ${displayNumber(String(removalArea))} m² scope area.`);
  if (Number.isFinite(excavationArea) && excavationArea > 0 && excavationArea !== area) assumptions.push(`Excavation is limited to the confirmed ${displayNumber(String(excavationArea))} m² scope area.`);
  if (accessLine) assumptions.push(sentence(accessLine));
  if (input.paverWasteBasisPoints > 0) assumptions.push(`Paver supply allows ${(input.paverWasteBasisPoints / 100).toFixed(0)}% waste; full-pack products are rounded up to complete packs for purchasing.`);

  const exclusions: string[] = [];
  if (/cartage\s+(?:excluded|extra|separate)|exclud(?:e|es|ed|ing)\s+cartage/i.test(input.operationalContext)) exclusions.push("Paver supplier cartage is excluded unless added as a separate approved delivery charge.");

  return { message, assumptions, exclusions };
}

export type CustomerPricingLine = { item_name: string; item_type: string; line_total_cents_inc_gst: number };
export type CustomerPricingGroup = { key: string; title: string; description: string; totalCentsIncGst: number };

function joinCustomerList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "quoted work";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export function groupCustomerPricingLines(lines: CustomerPricingLine[]): CustomerPricingGroup[] {
  let works = 0;
  let disposal = 0;
  let additional = 0;
  let hasMaterials = false;
  let hasLabour = false;
  let hasEquipment = false;
  let hasCombinedSupplyInstall = false;
  for (const line of lines) {
    if (line.item_type === "disposal") disposal += line.line_total_cents_inc_gst;
    else if (["material", "labour", "equipment"].includes(line.item_type)) {
      works += line.line_total_cents_inc_gst;
      if (line.item_type === "material") {
        hasMaterials = true;
        if (/\bsupply\s*(?:and|&)\s*install(?:ation)?\b/i.test(line.item_name)) hasCombinedSupplyInstall = true;
      }
      if (line.item_type === "labour") hasLabour = true;
      if (line.item_type === "equipment") hasEquipment = true;
    } else additional += line.line_total_cents_inc_gst;
  }
  const groups: CustomerPricingGroup[] = [];
  if (works > 0) {
    const included = [hasMaterials ? "approved materials" : null, hasLabour || hasCombinedSupplyInstall ? "installation labour" : null, hasEquipment ? "approved equipment" : null].filter((item): item is string => Boolean(item));
    const title = (hasMaterials && hasLabour) || hasCombinedSupplyInstall ? "Paving works – supply & installation" : hasMaterials ? "Paving materials" : hasLabour ? "Paving installation" : "Paving works";
    groups.push({ key: "paving-works", title, description: `Includes ${joinCustomerList(included)} for the quoted scope.`, totalCentsIncGst: works });
  }
  if (disposal > 0) groups.push({ key: "disposal", title: "Removal & waste disposal", description: "Approved disposal allowance for material removed as part of the quoted works.", totalCentsIncGst: disposal });
  if (additional > 0) groups.push({ key: "additional", title: "Additional quoted works", description: "Other approved charges included in this quote.", totalCentsIncGst: additional });
  return groups;
}
