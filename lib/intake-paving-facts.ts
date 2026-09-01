import { extractExistingPaverRemovalAreaM2 } from "./intake-scope-lexicon.ts";

export type PavingIntakeFacts = {
  baseDepthMm: number | null;
  beddingDepthMm: number | null;
  existingPaversRemovalAreaM2: number | null;
};

/**
 * Extracts paving facts that must not depend on AI interpretation.
 * Material identity wins over a casual section heading: brickies sand is bedding.
 */
export function extractPavingIntakeFacts(text: string): PavingIntakeFacts {
  const brickiesSand = /\b(\d+(?:\.\d+)?)\s*mm\s+(?:of\s+)?brick(?:ie|y|ies|ys)['’]?s?\s+sand\b/i.exec(text);

  return {
    // This helper only overrides a misclassified AI base when the material itself
    // deterministically identifies the paving layer. It does not invent a base.
    baseDepthMm: null,
    beddingDepthMm: brickiesSand ? Number(brickiesSand[1]) : null,
    existingPaversRemovalAreaM2: extractExistingPaverRemovalAreaM2(text),
  };
}

export function applyPavingIntakeFacts(result: Record<string, unknown>, text: string): Record<string, unknown> {
  const facts = extractPavingIntakeFacts(text);
  const next = { ...result };

  if (facts.beddingDepthMm !== null) {
    next.beddingDepthMm = facts.beddingDepthMm;
    // The live UAT case used the heading "Base" but explicitly named brickies sand.
    // Do not allow the same depth to enter both base and bedding quantity paths.
    if (Number(next.baseDepthMm) === facts.beddingDepthMm) next.baseDepthMm = null;
  }

  if (facts.existingPaversRemovalAreaM2 !== null) {
    next.existingPaversRemovalAreaM2 = facts.existingPaversRemovalAreaM2;
    const removalNote = `Remove ${facts.existingPaversRemovalAreaM2} m² of existing pavers.`;
    const current = typeof next.demolitionNotes === "string" ? next.demolitionNotes.trim() : "";
    next.demolitionNotes = current && /existing\s+pavers?|existing\s+paving/i.test(current)
      ? current
      : [removalNote, current].filter(Boolean).join(" ");
  }

  const confirmations = Array.isArray(next.requiresConfirmation)
    ? next.requiresConfirmation.filter((item): item is string => typeof item === "string")
    : [];
  next.requiresConfirmation = confirmations.filter((item) => {
    const field = item.trim();
    if (facts.beddingDepthMm !== null && /^beddingDepthMm\b/i.test(field)) return false;
    if (facts.existingPaversRemovalAreaM2 !== null && /^(?:demolitionNotes|existingPaversRemovalAreaM2)\b/i.test(field)) return false;
    return true;
  });

  return next;
}
