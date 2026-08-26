export type OperationalRequirementKind =
  | "paving_labour"
  | "restricted_access"
  | "manual_haul"
  | "mobilisation"
  | "site_cleanup"
  | "plate_compactor"
  | "brick_saw"
  | "spoil_disposal"
  | "channel_drain"
  | "drain_connection"
  | "extra_cutting";

export type OperationalRequirement = {
  kind: OperationalRequirementKind;
  label: string;
  detail: string;
  explicitQuantity: string | null;
  unitHint: "each" | "m" | null;
  suggestedItemTypes: Array<"labour" | "equipment" | "disposal" | "subcontractor" | "fee">;
};

export type WorkCostLine = {
  id: string;
  itemId: string;
  quantity: string;
};

const NUMBER_WORDS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

function normalizeCapturedNumber(value: string): string {
  return NUMBER_WORDS[value.toLowerCase()] ?? value;
}

function firstNumber(text: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match?.[1]) return normalizeCapturedNumber(match[1]);
  }
  return null;
}

function pushUnique(target: OperationalRequirement[], requirement: OperationalRequirement) {
  if (!target.some((item) => item.kind === requirement.kind)) target.push(requirement);
}

export function detectOperationalRequirements(rawText: string): OperationalRequirement[] {
  const text = rawText.toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return [];

  const requirements: OperationalRequirement[] = [];

  if (/handling|laying|lay the pavers|paver labour|paving labour/.test(text)) {
    pushUnique(requirements, {
      kind: "paving_labour",
      label: "Paver handling, cutting & laying",
      detail: "Labour was requested in the confirmed job description. Hours or another approved labour quantity still require estimator confirmation.",
      explicitQuantity: null,
      unitHint: null,
      suggestedItemTypes: ["labour"],
    });
  }

  if (/900\s*mm|no bobcat|tight access|restricted access|narrow access/.test(text)) {
    const width = firstNumber(text, [/(\d+(?:\.\d+)?)\s*mm\s+(?:wide|access)/, /access[^.]{0,40}?(\d+(?:\.\d+)?)\s*mm/]);
    pushUnique(requirements, {
      kind: "restricted_access",
      label: "Restricted access / no bobcat",
      detail: width ? `Confirmed access is approximately ${width} mm wide. Allow for the effect on labour or handling without inventing hours.` : "Restricted access was confirmed. Allow for the effect on labour or handling without inventing hours.",
      explicitQuantity: null,
      unitHint: null,
      suggestedItemTypes: ["labour", "fee"],
    });
  }

  if (/wheelbarrow|manual haul|move materials by hand/.test(text)) {
    const distance = firstNumber(text, [/(\d+(?:\.\d+)?)\s*m(?:etres?|eters?)?[^.]{0,45}(?:front|wheelbarrow|haul)/, /wheelbarrow[^.]{0,45}?(\d+(?:\.\d+)?)\s*m/]);
    pushUnique(requirements, {
      kind: "manual_haul",
      label: "Manual wheelbarrow haul",
      detail: distance ? `Confirmed manual haul distance is approximately ${distance} m. Do not convert this into labour hours automatically.` : "Manual material handling was requested. Do not convert this into labour hours automatically.",
      explicitQuantity: distance,
      unitHint: distance ? "m" : null,
      suggestedItemTypes: ["labour", "fee"],
    });
  }

  if (/mobilisation|mobilization/.test(text)) {
    const count = firstNumber(text, [
      /(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s+mobilisations?/,
      /(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s+mobilizations?/,
    ]);
    pushUnique(requirements, {
      kind: "mobilisation",
      label: "Mobilisations",
      detail: count ? `${count} mobilisations were explicitly confirmed.` : "Mobilisation was requested; confirm the count before pricing.",
      explicitQuantity: count,
      unitHint: count ? "each" : null,
      suggestedItemTypes: ["fee", "labour", "equipment"],
    });
  }

  if (/site clean[- ]?ups?|clean[- ]?ups?/.test(text)) {
    const count = firstNumber(text, [/(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:site\s+)?clean[- ]?ups?/]);
    pushUnique(requirements, {
      kind: "site_cleanup",
      label: "Site clean-ups",
      detail: count ? `${count} site clean-ups were explicitly confirmed.` : "Site clean-up was requested; confirm the pricing basis.",
      explicitQuantity: count,
      unitHint: count ? "each" : null,
      suggestedItemTypes: ["labour", "fee"],
    });
  }

  if (/plate compactor/.test(text)) {
    pushUnique(requirements, {
      kind: "plate_compactor",
      label: "Plate compactor hire",
      detail: "Plate compactor hire is required. Hire days were not inferred unless the estimator explicitly enters them.",
      explicitQuantity: null,
      unitHint: null,
      suggestedItemTypes: ["equipment"],
    });
  }

  if (/brick saw|paver saw|cutting saw/.test(text)) {
    pushUnique(requirements, {
      kind: "brick_saw",
      label: "Brick saw / cutting equipment",
      detail: "Brick saw cutting is required. Hire days or usage quantity must come from the estimator or an approved business rule.",
      explicitQuantity: null,
      unitHint: null,
      suggestedItemTypes: ["equipment", "fee"],
    });
  }

  if (/spoil disposal|dispose of excavated spoil|disposal of excavated spoil|tip fee|tip fees/.test(text)) {
    pushUnique(requirements, {
      kind: "spoil_disposal",
      label: "Excavated spoil disposal",
      detail: "Spoil disposal was requested. Disposal quantity/type must be confirmed; QuickQuote must not derive a skip count from text alone.",
      explicitQuantity: null,
      unitHint: null,
      suggestedItemTypes: ["disposal", "fee"],
    });
  }

  if (/channel drain/.test(text)) {
    const length = firstNumber(text, [/(\d+(?:\.\d+)?)\s*m(?:etre|eter)?s?\s+channel drain/, /channel drain[^.]{0,35}?(\d+(?:\.\d+)?)\s*m/]);
    pushUnique(requirements, {
      kind: "channel_drain",
      label: "Channel drain",
      detail: length ? `${length} m of channel drain was explicitly requested.` : "Channel drain work was requested; confirm the measured length.",
      explicitQuantity: length,
      unitHint: length ? "m" : null,
      suggestedItemTypes: ["subcontractor", "labour", "fee"],
    });
  }

  if (/existing drainage point|connect(?:ed|ion)?[^.]{0,40}drainage/.test(text)) {
    pushUnique(requirements, {
      kind: "drain_connection",
      label: "Drain connection",
      detail: "Connection to the existing drainage point was requested. Confirm whether it is separately priced or included with drain installation.",
      explicitQuantity: "1",
      unitHint: "each",
      suggestedItemTypes: ["subcontractor", "labour", "fee"],
    });
  }

  if (/extra cutting|cutting around|air-conditioning|air conditioning|garden bed|several corners/.test(text)) {
    pushUnique(requirements, {
      kind: "extra_cutting",
      label: "Extra cutting / obstructions",
      detail: "Extra cutting around site obstructions was confirmed. Labour or equipment quantity must be estimator-approved.",
      explicitQuantity: null,
      unitHint: null,
      suggestedItemTypes: ["labour", "equipment", "fee"],
    });
  }

  return requirements;
}

export function newWorkCostLine(id: string): WorkCostLine {
  return { id, itemId: "", quantity: "" };
}

export function workCostLinesReady(lines: WorkCostLine[]): boolean {
  return lines.every((line) => {
    if (!line.itemId && !line.quantity.trim()) return true;
    return Boolean(line.itemId) && /^(0|[1-9][0-9]*)(?:\.[0-9]{1,5})?$/.test(line.quantity.trim()) && Number(line.quantity) > 0;
  });
}
