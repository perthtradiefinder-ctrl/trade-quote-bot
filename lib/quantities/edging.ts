const SCALE = 100_000n;
const LITRES_PER_M3 = 1_000n;
const TEN_METRES = 10n * SCALE;

export type EdgingHaunchingRecipe = {
  sandShovelsPer10m: string;
  shovelLitres: string;
  cementBagsPer10m: string;
  cementBagKg: string;
};

export type EdgingHaunchingResult = {
  edgingM: string;
  brickiesSandShovels: string;
  brickiesSandLitres: string;
  brickiesSandM3: string;
  cementBags: string;
  cementKg: string;
};

function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("denominator must be positive");
  if (numerator < 0n) return -divideRoundHalfUp(-numerator, denominator);
  return (numerator + denominator / 2n) / denominator;
}

function parse(value: string, name: string, allowZero = false): bigint {
  const clean = value.trim();
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,5}))?$/.exec(clean);
  if (!match) throw new TypeError(`${name} must be a decimal with at most five places`);
  const scaled = BigInt(match[1]) * SCALE + BigInt((match[2] ?? "").padEnd(5, "0") || "0");
  if ((!allowZero && scaled <= 0n) || scaled > 1_000_000_000n * SCALE) throw new RangeError(`${name} is out of range`);
  return scaled;
}

function multiply(left: bigint, right: bigint): bigint {
  return divideRoundHalfUp(left * right, SCALE);
}

function format(value: bigint): string {
  const whole = value / SCALE;
  const remainder = value % SCALE;
  if (remainder === 0n) return whole.toString();
  return `${whole}.${remainder.toString().padStart(5, "0").replace(/0+$/, "")}`;
}

/**
 * Deterministically expands exposed paving edge metres into the business-approved
 * haunching recipe. No price or waste is invented here.
 */
export function calculateEdgingHaunchingQuantities(edgingM: string, recipe: EdgingHaunchingRecipe): EdgingHaunchingResult {
  const edge = parse(edgingM, "edgingM", true);
  const shovelsPer10m = parse(recipe.sandShovelsPer10m, "sandShovelsPer10m");
  const shovelLitres = parse(recipe.shovelLitres, "shovelLitres");
  const bagsPer10m = parse(recipe.cementBagsPer10m, "cementBagsPer10m");
  const bagKg = parse(recipe.cementBagKg, "cementBagKg");

  const shovels = divideRoundHalfUp(edge * shovelsPer10m, TEN_METRES);
  const sandLitres = multiply(shovels, shovelLitres);
  const sandM3 = divideRoundHalfUp(sandLitres, LITRES_PER_M3);
  const cementBags = divideRoundHalfUp(edge * bagsPer10m, TEN_METRES);
  const cementKg = multiply(cementBags, bagKg);

  return Object.freeze({
    edgingM: format(edge),
    brickiesSandShovels: format(shovels),
    brickiesSandLitres: format(sandLitres),
    brickiesSandM3: format(sandM3),
    cementBags: format(cementBags),
    cementKg: format(cementKg),
  });
}
