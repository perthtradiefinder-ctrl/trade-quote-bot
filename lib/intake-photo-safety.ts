const MEASUREMENT_TOKEN = /\b\d+(?:\.\d+)?\s*(?:mm|cm|m(?:2|²)?|metres?|meters?|sqm|square\s+metres?|square\s+meters?)\b/gi;

function canonicalMeasurementTokens(value: string): string[] {
  return Array.from(value.matchAll(MEASUREMENT_TOKEN), (match) => match[0]
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/meters?/g, "metres")
    .replace(/squaremetres?/g, "m2")
    .replace(/sqm/g, "m2")
    .replace(/m²/g, "m2"));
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

  if (Array.isArray(result.otherNotes)) {
    next.otherNotes = result.otherNotes.filter(
      (item): item is string => typeof item === "string" && !hasUnsupportedNumericMeasurement(item, estimatorText),
    );
  }

  next.requiresConfirmation = Array.from(confirmationSet).slice(0, 12);
  return next;
}
