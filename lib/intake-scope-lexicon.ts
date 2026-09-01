export const SCOPE_LEXICON = {
  paverRemovalActions: ["remove", "lift", "lift and remove", "take up", "take up and remove", "pull up", "pull up and remove", "rip up", "rip up and remove"] as const,
  paverTerms: ["existing paver", "existing pavers", "existing paving", "paver", "pavers", "paving"] as const,
  excavationActions: ["remove", "excavate", "excavation", "dig", "dig out", "strip"] as const,
  excavationMaterials: ["soil", "sand", "material", "fill", "dirt", "earth", "ground"] as const,
  areaUnits: ["sqm", "msq", "m²", "m2", "m sq", "sq m", "square metres", "square meters"] as const,
};

const AREA_UNIT = String.raw`(?:m2|m²|sqm|msq|m\s*sq|sq\s*m|square\s*met(?:re|er)s?)`;
const AREA_END = String.raw`(?=\s|[,.;:)]|$)`;
const REMOVAL_ACTION = String.raw`(?:lift\s+and\s+remove|take\s+up\s+and\s+remove|pull\s+up\s+and\s+remove|rip\s+up\s+and\s+remove|remove|lift|take\s+up|pull\s+up|rip\s+up)`;
const PAVER_TERM = String.raw`(?:(?:existing\s+)?pavers?|existing\s+paving|paving)`;
const EXCAVATION_ACTION = String.raw`(?:remove|excavat(?:e|ion)|dig(?:\s+out)?|strip)`;
const EXCAVATION_MATERIAL = String.raw`(?:soil|sand|material|fill|dirt|earth|ground)`;
const NUMBER = String.raw`(\d+(?:\.\d+)?)`;

function firstNumberMatch(text: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return Number(match[1]);
  }
  return null;
}

/**
 * Extracts a separately stated existing-paver removal area from normal estimator language.
 * Word order is deliberately flexible so field extraction does not depend on a scripted sentence.
 */
export function extractExistingPaverRemovalAreaM2(text: string): number | null {
  return firstNumberMatch(text, [
    new RegExp(String.raw`\b${REMOVAL_ACTION}\s+(?:the\s+)?${PAVER_TERM}\s+(?:from|over|across|on|for)\s+${NUMBER}\s*${AREA_UNIT}${AREA_END}`, "i"),
    new RegExp(String.raw`\b${REMOVAL_ACTION}\s+${NUMBER}\s*${AREA_UNIT}${AREA_END}\s+(?:of\s+)?(?:the\s+)?${PAVER_TERM}\b`, "i"),
    new RegExp(String.raw`\b${NUMBER}\s*${AREA_UNIT}${AREA_END}\s+(?:of\s+)?(?:the\s+)?${PAVER_TERM}\b[^\n;]{0,24}\b(?:to\s+be\s+)?${REMOVAL_ACTION}\b`, "i"),
  ]);
}

export type ExcavationLexiconFacts = {
  areaM2: number | null;
  depthMm: number | null;
};

/**
 * Extracts an explicitly limited excavation area/depth pair. Area units deliberately accept
 * estimator shorthand such as sqm/msq as well as m²/m2 and written square metres/meters.
 */
export function extractExcavationScopeFacts(text: string): ExcavationLexiconFacts {
  const patterns = [
    new RegExp(String.raw`\b${EXCAVATION_ACTION}\s+${NUMBER}\s*mm\s+(?:of\s+${EXCAVATION_MATERIAL}\s+)?(?:from|over|across|on)\s+${NUMBER}\s*${AREA_UNIT}${AREA_END}`, "i"),
    new RegExp(String.raw`\b${EXCAVATION_ACTION}\s+(?:the\s+)?${EXCAVATION_MATERIAL}\s+(?:to|by|at|depth\s+of)?\s*${NUMBER}\s*mm\s+(?:from|over|across|on)\s+${NUMBER}\s*${AREA_UNIT}${AREA_END}`, "i"),
    new RegExp(String.raw`\b${NUMBER}\s*${AREA_UNIT}${AREA_END}[^\n;]{0,45}\b${EXCAVATION_ACTION}\b[^\n;]{0,35}\b${NUMBER}\s*mm\b`, "i"),
  ];

  for (let index = 0; index < patterns.length; index += 1) {
    const match = patterns[index].exec(text);
    if (!match) continue;
    if (index < 2) return { depthMm: Number(match[1]), areaM2: Number(match[2]) };
    return { areaM2: Number(match[1]), depthMm: Number(match[2]) };
  }

  return { areaM2: null, depthMm: null };
}
