export type AreaMeasurement = {
  lengthM: number;
  widthM: number;
  areaM2: number;
};

export type AreaMeasurementResult = {
  measurements: AreaMeasurement[];
  totalAreaM2: number | null;
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function validDimension(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= 250;
}

function pushMeasurement(target: AreaMeasurement[], lengthM: number, widthM: number): void {
  if (!validDimension(lengthM) || !validDimension(widthM)) return;
  if (target.some((item) => item.lengthM === lengthM && item.widthM === widthM)) return;
  target.push({ lengthM, widthM, areaM2: round2(lengthM * widthM) });
}

/**
 * Extracts only dimensions explicitly supplied by the estimator as metre-based
 * area measurements. It deliberately ignores photo content and millimetre
 * product dimensions such as 330 x 165 x 60 mm.
 */
export function extractAreaMeasurements(text: string): AreaMeasurementResult {
  const source = text.replace(/×/g, "x");
  const measurements: AreaMeasurement[] = [];

  // Strongest signal: each dimension pair is explicitly followed by a metre unit.
  const explicitMetres = /(\d+(?:\.\d+)?)\s*(?:m(?:et(?:re|er)s?)?\s*)?(?:x|by)\s*(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?)\b/gi;
  for (const match of source.matchAll(explicitMetres)) {
    pushMeasurement(measurements, Number(match[1]), Number(match[2]));
  }

  // Also support natural job notes such as:
  // "3 areas in metres\n6.9 x 1.9\n6.5 x 1.5\n16.8 x 1.4".
  if (measurements.length === 0) {
    const areaContext = /\b(?:areas?|sections?)\b[^\n]{0,40}\b(?:in\s+)?(?:metres?|meters?)\b/i.exec(source);
    if (areaContext) {
      const start = (areaContext.index ?? 0) + areaContext[0].length;
      const segment = source.slice(start, start + 500);
      const contextualPairs = /(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)(?!\s*(?:x|by)\s*\d)/gi;
      for (const match of segment.matchAll(contextualPairs)) {
        const tail = segment.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 12);
        if (/^\s*mm\b/i.test(tail)) continue;
        pushMeasurement(measurements, Number(match[1]), Number(match[2]));
      }
    }
  }

  if (measurements.length === 0) return { measurements, totalAreaM2: null };
  return {
    measurements,
    totalAreaM2: round2(measurements.reduce((sum, item) => sum + item.areaM2, 0)),
  };
}

export function formatAreaMeasurements(measurements: AreaMeasurement[]): string {
  return measurements
    .map((item, index) => `Area ${index + 1}: ${item.lengthM} x ${item.widthM} m = ${item.areaM2.toFixed(2)} m²`)
    .join("; ");
}
