export type ExcavationScopeGuard = {
  appliesToWholePavingArea: boolean;
  partialAreaM2: number | null;
  depthMm: number | null;
};

/**
 * Detects explicit partial-area excavation/removal instructions.
 * A partial-area depth must never be fed into the whole-job paving quantity input.
 */
export function detectPartialExcavationScope(text: string): ExcavationScopeGuard {
  const patterns = [
    /\b(?:remove|excavat(?:e|ion)|dig(?:\s+out)?)\s+(\d+(?:\.\d+)?)\s*mm\s+(?:of\s+(?:soil|sand|material)\s+)?(?:from|over|across)\s+(\d+(?:\.\d+)?)\s*(?:m2|m²|sqm|square\s*met(?:re|er)s?)\b/i,
    /\b(\d+(?:\.\d+)?)\s*(?:m2|m²|sqm|square\s*met(?:re|er)s?)\b[^\n]{0,40}\b(?:remove|excavat(?:e|ion)|dig(?:\s+out)?)\b[^\n]{0,30}\b(\d+(?:\.\d+)?)\s*mm\b/i,
  ];

  const first = patterns[0].exec(text);
  if (first) return { appliesToWholePavingArea: false, depthMm: Number(first[1]), partialAreaM2: Number(first[2]) };

  const second = patterns[1].exec(text);
  if (second) return { appliesToWholePavingArea: false, depthMm: Number(second[2]), partialAreaM2: Number(second[1]) };

  return { appliesToWholePavingArea: true, partialAreaM2: null, depthMm: null };
}
