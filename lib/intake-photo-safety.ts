import { detectPartialExcavationScope } from "./intake-excavation-scope.ts";

const MEASUREMENT_TOKEN = /\b\d+(?:\.\d+)?\s*(?:mm|cm|m(?:2|²)?|metres?|meters?|sqm|msq|m\s*sq|sq\s*m|square\s+metres?|square\s+meters?)(?=\s|[,.;:)\-]|$)/gi;

function canonicalMeasurementTokens(value: string): string[] {
  return Array.from(value.matchAll(MEASUREMENT_TOKEN), (match) => match[0]
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/squaremetres?/g, "m2")
    .replace(/squaremeters?/g, "m2")
    .replace(/msq/g, "m2")
    .replace(/sqm/g, "m2")
    .replace(/m²/g, "m2")
    .replace(/metres?/g, "m")
    .replace(/meters?/g, "m"));
}

export function hasUnsupportedNumericMeasurement(note: string, estimatorText: string): boolean {
  const noteTokens = canonicalMeasurementTokens(note);
  if (noteTokens.length === 0) return false;
  const textTokens = new Set(canonicalMeasurementTokens(estimatorText));
  return noteTokens.some((token) => !textTokens.has(token));
}

export function sanitizePhotoNumericNotes(
  result: Record<string, unknown>,
  estimatorText: string,
): Record<string, unknown> {
  const next = { ...result };
  const confirmationSet = new Set(
    Array.isArray(result.requiresConfirmation)
      ? result.requiresConfirmation.filter((item): item is string => typeof item === "string")
      : [],
  );

  for (const field of ["accessNotes", "materialNotes", "demolitionNotes"] as const) {
    const value = result[field];
    if (typeof value === "string" && hasUnsupportedNumericMeasurement(value, estimatorText)) {
      next[field] = null;
      confirmationSet.add(field);
    }
  }

  const safeOtherNotes = Array.isArray(result.otherNotes)
    ? result.otherNotes.filter(
      (item): item is string => typeof item === "string" && !hasUnsupportedNumericMeasurement(item, estimatorText),
    )
    : [];

  // Keep an explicitly partial excavation area separate from the paving area. The
  // deterministic quantity engine consumes both fields and never expands this depth
  // across the whole paving job.
  const excavationScope = detectPartialExcavationScope(estimatorText);
  if (!excavationScope.appliesToWholePavingArea && excavationScope.partialAreaM2 !== null && excavationScope.depthMm !== null) {
    next.excavationAreaM2 = excavationScope.partialAreaM2;
    next.excavationDepthMm = excavationScope.depthMm;
    confirmationSet.delete("excavationAreaM2");
    confirmationSet.delete("excavationDepthMm");
    const partialNote = `Partial excavation: ${excavationScope.partialAreaM2} m² at ${excavationScope.depthMm} mm; limited to this scope area.`;
    next.otherNotes = [partialNote, ...safeOtherNotes.filter((item) => !/^Partial excavation:/i.test(item))].slice(0, 12);
  } else {
    next.otherNotes = safeOtherNotes;
  }

  next.requiresConfirmation = Array.from(confirmationSet).slice(0, 12);
  return next;
}
