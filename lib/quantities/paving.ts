export const QUANTITY_DECIMAL_PLACES = 5 as const;
export const QUANTITY_SCALE = 100_000n;
const BASIS_POINT_SCALE = 10_000n;
const MM_PER_METRE = 1_000n;
const MAX_DECIMAL_VALUE = 1_000_000_000n * QUANTITY_SCALE;

export type PavingQuantityFactors = {
  /**
   * Converts finished compacted roadbase volume into loose/order volume.
   * 10000 = 1.0000x, 12000 = 1.2000x.
   * This is a physical conversion factor, not price-book waste.
   */
  roadbaseCompactionFactorBasisPoints: number;
  /** Loose bulk density used for ordering roadbase, in tonnes per loose m3. */
  roadbaseLooseDensityTonnesPerM3: string;
  /**
   * Converts finished bedding volume into loose/order bedding-sand volume.
   * 10000 = 1.0000x. This is a physical conversion factor, not price-book waste.
   */
  beddingCompactionFactorBasisPoints: number;
};

export type PavingQuantityInput = {
  /** Measured paving area before any price-book waste. */
  areaM2: string;
  /** Explicit excavation scope area. Omit only when excavation applies to the whole paving area. Zero means no excavation area. */
  excavationAreaM2?: string;
  /** Total excavation depth below existing/finished surface. */
  excavationDepthMm: string;
  /** Finished compacted roadbase depth. */
  baseDepthMm: string;
  /** Finished bedding-sand depth. */
  beddingDepthMm: string;
  /** Measured edging length before any price-book waste. */
  edgingM: string;
  factors: PavingQuantityFactors;
};

export type PavingQuantityResult = {
  /** Base measured paving quantity. Price-book waste must be applied later by pricing. */
  pavingAreaM2: string;
  excavationAreaM2: string;
  excavationVolumeM3: string;
  compactedBaseVolumeM3: string;
  roadbaseOrderVolumeM3: string;
  roadbaseTonnes: string;
  compactedBeddingVolumeM3: string;
  beddingSandOrderVolumeM3: string;
  edgingM: string;
};

type FixedDecimal = {
  scaled: bigint;
  canonical: string;
};

function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("rounding denominator must be positive");
  if (numerator < 0n) return -divideRoundHalfUp(-numerator, denominator);
  return (numerator + denominator / 2n) / denominator;
}

function formatScaled(value: bigint): string {
  if (value < 0n) throw new RangeError("quantity cannot be negative");
  const whole = value / QUANTITY_SCALE;
  const remainder = value % QUANTITY_SCALE;
  if (remainder === 0n) return whole.toString();

  const fraction = remainder
    .toString()
    .padStart(QUANTITY_DECIMAL_PLACES, "0")
    .replace(/0+$/, "");
  return `${whole}.${fraction}`;
}

function parseDecimal(value: string, name: string, allowZero = false): FixedDecimal {
  const clean = value.trim();
  const match = /^(0|[1-9][0-9]*)(?:[.]([0-9]{1,5}))?$/.exec(clean);
  if (!match) {
    throw new TypeError(`${name} must be a non-negative decimal string with at most five decimal places`);
  }

  const whole = match[1];
  const fraction = match[2] ?? "";
  const scaled = BigInt(whole) * QUANTITY_SCALE + BigInt(fraction.padEnd(QUANTITY_DECIMAL_PLACES, "0") || "0");

  if ((!allowZero && scaled <= 0n) || scaled > MAX_DECIMAL_VALUE) {
    throw new RangeError(
      allowZero
        ? `${name} must be between zero and 1,000,000,000`
        : `${name} must be greater than zero and no more than 1,000,000,000`
    );
  }

  return { scaled, canonical: formatScaled(scaled) };
}

function assertBasisPoints(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 10_000 || value > 50_000) {
    throw new RangeError(`${name} must be a safe integer between 10000 and 50000 basis points`);
  }
  return BigInt(value);
}

function areaDepthToVolume(areaScaled: bigint, depthMmScaled: bigint): bigint {
  // (area_m2 * depth_mm / 1000) expressed back at QUANTITY_SCALE.
  return divideRoundHalfUp(areaScaled * depthMmScaled, QUANTITY_SCALE * MM_PER_METRE);
}

function applyBasisPointFactor(quantityScaled: bigint, factorBasisPoints: bigint): bigint {
  return divideRoundHalfUp(quantityScaled * factorBasisPoints, BASIS_POINT_SCALE);
}

function multiplyScaled(left: bigint, right: bigint): bigint {
  return divideRoundHalfUp(left * right, QUANTITY_SCALE);
}

/**
 * Deterministically applies an explicitly confirmed waste allowance to a physical quantity.
 * This is for non-priced/customer-supplied order guidance. It does not read or replace
 * price-book waste, and must never be applied to a priced line that already has price-book waste.
 */
export function calculateQuantityWithWasteBasisPoints(quantity: string, wasteBasisPoints: number): string {
  const base = parseDecimal(quantity, "quantity", true);
  if (!Number.isSafeInteger(wasteBasisPoints) || wasteBasisPoints < 0 || wasteBasisPoints > 10_000) {
    throw new RangeError("wasteBasisPoints must be a safe integer from 0 to 10000");
  }
  const factor = BASIS_POINT_SCALE + BigInt(wasteBasisPoints);
  return formatScaled(applyBasisPointFactor(base.scaled, factor));
}

/**
 * Deterministically derives physical paving quantities from site measurements.
 *
 * Important contract:
 * - Outputs are BASE quantities.
 * - Price-book waste is deliberately NOT applied here.
 * - Physical compaction/order factors are explicit inputs and are not template constants.
 * - All outputs use round-half-up and canonical decimal strings with max 5 dp.
 */
export function calculatePavingQuantities(input: PavingQuantityInput): PavingQuantityResult {
  const area = parseDecimal(input.areaM2, "areaM2");
  const excavationArea = input.excavationAreaM2?.trim()
    ? parseDecimal(input.excavationAreaM2, "excavationAreaM2", true)
    : area;
  const excavationDepth = parseDecimal(input.excavationDepthMm, "excavationDepthMm", true);
  const baseDepth = parseDecimal(input.baseDepthMm, "baseDepthMm", true);
  const beddingDepth = parseDecimal(input.beddingDepthMm, "beddingDepthMm", true);
  const edging = parseDecimal(input.edgingM, "edgingM", true);

  const roadbaseCompactionFactor = assertBasisPoints(
    input.factors.roadbaseCompactionFactorBasisPoints,
    "factors.roadbaseCompactionFactorBasisPoints"
  );
  const beddingCompactionFactor = assertBasisPoints(
    input.factors.beddingCompactionFactorBasisPoints,
    "factors.beddingCompactionFactorBasisPoints"
  );
  const roadbaseLooseDensity = parseDecimal(
    input.factors.roadbaseLooseDensityTonnesPerM3,
    "factors.roadbaseLooseDensityTonnesPerM3"
  );

  const excavationVolume = areaDepthToVolume(excavationArea.scaled, excavationDepth.scaled);
  const compactedBaseVolume = areaDepthToVolume(area.scaled, baseDepth.scaled);
  const roadbaseOrderVolume = applyBasisPointFactor(compactedBaseVolume, roadbaseCompactionFactor);
  const roadbaseTonnes = multiplyScaled(roadbaseOrderVolume, roadbaseLooseDensity.scaled);

  const compactedBeddingVolume = areaDepthToVolume(area.scaled, beddingDepth.scaled);
  const beddingSandOrderVolume = applyBasisPointFactor(compactedBeddingVolume, beddingCompactionFactor);

  return Object.freeze({
    pavingAreaM2: area.canonical,
    excavationAreaM2: excavationArea.canonical,
    excavationVolumeM3: formatScaled(excavationVolume),
    compactedBaseVolumeM3: formatScaled(compactedBaseVolume),
    roadbaseOrderVolumeM3: formatScaled(roadbaseOrderVolume),
    roadbaseTonnes: formatScaled(roadbaseTonnes),
    compactedBeddingVolumeM3: formatScaled(compactedBeddingVolume),
    beddingSandOrderVolumeM3: formatScaled(beddingSandOrderVolume),
    edgingM: edging.canonical,
  });
}
