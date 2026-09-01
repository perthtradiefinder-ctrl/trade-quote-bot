import { extractExcavationScopeFacts } from "./intake-scope-lexicon.ts";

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
  const facts = extractExcavationScopeFacts(text);
  if (facts.areaM2 !== null && facts.depthMm !== null) {
    return {
      appliesToWholePavingArea: false,
      partialAreaM2: facts.areaM2,
      depthMm: facts.depthMm,
    };
  }

  return { appliesToWholePavingArea: true, partialAreaM2: null, depthMm: null };
}
