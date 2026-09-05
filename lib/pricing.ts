import { createHash } from "node:crypto";

export const PRICING_ENGINE_VERSION = "pricing-v2" as const;
export const QUANTITY_SCALE = 100_000n;
const BASIS_POINT_SCALE = 10_000n;
const MAX_LINE_COUNT = 500;
const MAX_QUANTITY_MICROUNITS = 1_000_000_000n * QUANTITY_SCALE;

const ITEM_TYPES = new Set([
  "material",
  "labour",
  "equipment",
  "subcontractor",
  "disposal",
  "fee",
]);

const UNIT_CODES = new Set(["each", "m", "m2", "m3", "kg", "tonne", "hour", "day", "fixed"]);

export type PricingMode = "fixed_sell" | "cost_plus";

export type PricingSource =
  | { kind: "price_book_item_version"; itemId: string; version: number }
  | { kind: "legacy_rate_card"; itemCode: string };

export type PricingLineInput = {
  lineId: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  unitCode: string;
  quantity: string;
  pricingMode: PricingMode;
  unitCostCentsExGst: number | null;
  unitSellCentsExGst: number | null;
  wasteBasisPoints?: number;
  markupBasisPoints?: number | null;
  gstApplicable?: boolean;
  source: PricingSource;
};

export type PricingInput = {
  businessId: string;
  currencyCode: "AUD";
  gstRegistered: boolean;
  gstRateBasisPoints: number;
  defaultMarkupBasisPoints: number;
  depositBasisPoints?: number;
  depositItemTypes?: string[];
  lines: PricingLineInput[];
};

export type PricingLineResult = {
  lineId: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  unitCode: string;
  quantity: string;
  quantityMicrounits: string;
  costQuantityMicrounits: string;
  pricingMode: PricingMode;
  wasteBasisPoints: number;
  markupBasisPoints: number | null;
  unitCostCentsExGst: number | null;
  unitSellCentsExGst: number | null;
  lineCostCentsExGst: number | null;
  lineSellCentsExGst: number;
  gstCents: number;
  lineTotalCentsIncGst: number;
  gstApplicable: boolean;
  source: PricingSource;
};

export type PricingResult = {
  calculationVersion: typeof PRICING_ENGINE_VERSION;
  inputHash: string;
  inputSnapshot: Readonly<PricingInput>;
  lines: readonly PricingLineResult[];
  subtotalCentsExGst: number;
  gstCents: number;
  totalCentsIncGst: number;
  depositCentsIncGst: number;
  totalCostCentsExGst: number | null;
  grossProfitCentsExGst: number | null;
  grossMarginBasisPoints: number | null;
  costStatus: "complete" | "incomplete";
};

function assertSafeInteger(value: number, name: string, minimum: number, maximum: number): void {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${name} must be a safe integer between ${minimum} and ${maximum}`);
  }
}

function assertNonEmpty(value: string, name: string, maximum = 200): string {
  const clean = value.trim();
  if (clean.length === 0 || clean.length > maximum) {
    throw new TypeError(`${name} must contain between 1 and ${maximum} characters`);
  }
  return clean;
}

function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("Rounding denominator must be positive");
  if (numerator < 0n) return -divideRoundHalfUp(-numerator, denominator);
  return (numerator + denominator / 2n) / denominator;
}

function toSafeNumber(value: bigint, name: string): number {
  const maximum = BigInt(Number.MAX_SAFE_INTEGER);
  if (value < -maximum || value > maximum) {
    throw new RangeError(`${name} exceeds the safe integer range`);
  }
  return Number(value);
}

function parseQuantity(value: string): { normalized: string; microunits: bigint } {
  const clean = value.trim();
  const match = /^(0|[1-9][0-9]*)(?:[.]([0-9]{1,5}))?$/.exec(clean);
  if (!match) {
    throw new TypeError("quantity must be a non-negative decimal string with at most five decimal places");
  }

  const whole = match[1];
  const fraction = match[2] ?? "";
  const microunits = BigInt(whole) * QUANTITY_SCALE + BigInt(fraction.padEnd(5, "0") || "0");
  if (microunits <= 0n || microunits > MAX_QUANTITY_MICROUNITS) {
    throw new RangeError("quantity must be greater than zero and no more than 1,000,000,000 units");
  }

  const trimmedFraction = fraction.replace(/0+$/, "");
  return {
    normalized: trimmedFraction ? `${whole}.${trimmedFraction}` : whole,
    microunits,
  };
}

export function decimalQuantityToMicrounits(value: string): bigint {
  return parseQuantity(value).microunits;
}

export function audDollarsToCents(value: string): number {
  const clean = value.trim();
  const match = /^(0|[1-9][0-9]*)(?:[.]([0-9]{1,2}))?$/.exec(clean);
  if (!match) {
    throw new TypeError("AUD amount must be a non-negative decimal string with at most two decimal places");
  }
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  return toSafeNumber(cents, "AUD cents");
}

export function centsToAudNumber(cents: number): number {
  assertSafeInteger(cents, "cents", 0, Number.MAX_SAFE_INTEGER);
  return cents / 100;
}

export function formatAudCents(cents: number): string {
  assertSafeInteger(cents, "cents", 0, Number.MAX_SAFE_INTEGER);
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, "0");
  return `$${whole.toLocaleString("en-AU")}.${fraction}`;
}

function normalizeSource(source: PricingSource): PricingSource {
  if (source.kind === "price_book_item_version") {
    const itemId = assertNonEmpty(source.itemId, "source.itemId", 100);
    assertSafeInteger(source.version, "source.version", 1, 2_147_483_647);
    return { kind: source.kind, itemId, version: source.version };
  }
  if (source.kind === "legacy_rate_card") {
    return {
      kind: source.kind,
      itemCode: assertNonEmpty(source.itemCode, "source.itemCode", 100),
    };
  }
  throw new TypeError("source.kind is invalid");
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value as Readonly<T>;
}

export function calculateQuote(input: PricingInput): PricingResult {
  const businessId = assertNonEmpty(input.businessId, "businessId", 100);
  if (input.currencyCode !== "AUD") throw new TypeError("currencyCode must be AUD");
  assertSafeInteger(input.gstRateBasisPoints, "gstRateBasisPoints", 0, 10_000);
  assertSafeInteger(input.defaultMarkupBasisPoints, "defaultMarkupBasisPoints", 0, 100_000);
  const depositBasisPoints = input.depositBasisPoints ?? 0;
  assertSafeInteger(depositBasisPoints, "depositBasisPoints", 0, 10_000);

  if (!Array.isArray(input.lines) || input.lines.length === 0 || input.lines.length > MAX_LINE_COUNT) {
    throw new RangeError(`lines must contain between 1 and ${MAX_LINE_COUNT} entries`);
  }

  const depositItemTypes = [...new Set(input.depositItemTypes ?? ["material"])]
    .map((itemType) => itemType.trim().toLowerCase());
  for (const itemType of depositItemTypes) {
    if (!ITEM_TYPES.has(itemType)) throw new TypeError(`deposit item type ${itemType} is invalid`);
  }

  const seenLineIds = new Set<string>();
  const normalizedLines: PricingLineInput[] = [];
  const results: PricingLineResult[] = [];

  for (const [index, line] of input.lines.entries()) {
    const prefix = `lines[${index}]`;
    const lineId = assertNonEmpty(line.lineId, `${prefix}.lineId`, 100);
    if (seenLineIds.has(lineId)) throw new TypeError(`duplicate lineId: ${lineId}`);
    seenLineIds.add(lineId);

    const itemCode = assertNonEmpty(line.itemCode, `${prefix}.itemCode`, 100);
    const itemName = assertNonEmpty(line.itemName, `${prefix}.itemName`, 200);
    const itemType = line.itemType.trim().toLowerCase();
    const unitCode = line.unitCode.trim().toLowerCase();
    if (!ITEM_TYPES.has(itemType)) throw new TypeError(`${prefix}.itemType is invalid`);
    if (!UNIT_CODES.has(unitCode)) throw new TypeError(`${prefix}.unitCode is invalid`);
    if (line.pricingMode !== "fixed_sell" && line.pricingMode !== "cost_plus") {
      throw new TypeError(`${prefix}.pricingMode is invalid`);
    }

    const quantity = parseQuantity(line.quantity);
    const wasteBasisPoints = line.wasteBasisPoints ?? 0;
    assertSafeInteger(wasteBasisPoints, `${prefix}.wasteBasisPoints`, 0, 10_000);
    const markupBasisPoints = line.markupBasisPoints ?? input.defaultMarkupBasisPoints;
    assertSafeInteger(markupBasisPoints, `${prefix}.markupBasisPoints`, 0, 100_000);

    if (line.unitCostCentsExGst !== null) {
      assertSafeInteger(line.unitCostCentsExGst, `${prefix}.unitCostCentsExGst`, 0, Number.MAX_SAFE_INTEGER);
    }
    if (line.unitSellCentsExGst !== null) {
      assertSafeInteger(line.unitSellCentsExGst, `${prefix}.unitSellCentsExGst`, 0, Number.MAX_SAFE_INTEGER);
    }
    if (line.pricingMode === "fixed_sell" && line.unitSellCentsExGst === null) {
      throw new TypeError(`${prefix}.unitSellCentsExGst is required for fixed_sell`);
    }
    if (line.pricingMode === "cost_plus" && line.unitCostCentsExGst === null) {
      throw new TypeError(`${prefix}.unitCostCentsExGst is required for cost_plus`);
    }
    if (line.pricingMode === "cost_plus" && line.unitSellCentsExGst !== null) {
      throw new TypeError(`${prefix}.unitSellCentsExGst must be null for cost_plus`);
    }

    const source = normalizeSource(line.source);
    const costQuantityMicrounits = divideRoundHalfUp(
      quantity.microunits * (BASIS_POINT_SCALE + BigInt(wasteBasisPoints)),
      BASIS_POINT_SCALE
    );
    const lineCost = line.unitCostCentsExGst === null
      ? null
      : divideRoundHalfUp(costQuantityMicrounits * BigInt(line.unitCostCentsExGst), QUANTITY_SCALE);
    const lineSell = line.pricingMode === "fixed_sell"
      ? divideRoundHalfUp(quantity.microunits * BigInt(line.unitSellCentsExGst!), QUANTITY_SCALE)
      : divideRoundHalfUp(lineCost! * (BASIS_POINT_SCALE + BigInt(markupBasisPoints)), BASIS_POINT_SCALE);
    const gstApplicable = line.gstApplicable ?? true;
    const gst = input.gstRegistered && gstApplicable
      ? divideRoundHalfUp(lineSell * BigInt(input.gstRateBasisPoints), BASIS_POINT_SCALE)
      : 0n;

    const normalizedLine: PricingLineInput = {
      lineId,
      itemCode,
      itemName,
      itemType,
      unitCode,
      quantity: quantity.normalized,
      pricingMode: line.pricingMode,
      unitCostCentsExGst: line.unitCostCentsExGst,
      unitSellCentsExGst: line.unitSellCentsExGst,
      wasteBasisPoints,
      markupBasisPoints: line.pricingMode === "cost_plus" ? markupBasisPoints : null,
      gstApplicable,
      source,
    };
    normalizedLines.push(normalizedLine);
    results.push({
      ...normalizedLine,
      wasteBasisPoints,
      markupBasisPoints: line.pricingMode === "cost_plus" ? markupBasisPoints : null,
      gstApplicable,
      quantityMicrounits: quantity.microunits.toString(),
      costQuantityMicrounits: costQuantityMicrounits.toString(),
      lineCostCentsExGst: lineCost === null ? null : toSafeNumber(lineCost, `${prefix} cost`),
      lineSellCentsExGst: toSafeNumber(lineSell, `${prefix} sell`),
      gstCents: toSafeNumber(gst, `${prefix} GST`),
      lineTotalCentsIncGst: toSafeNumber(lineSell + gst, `${prefix} total`),
    });
  }

  const inputSnapshot: PricingInput = {
    businessId,
    currencyCode: "AUD",
    gstRegistered: input.gstRegistered,
    gstRateBasisPoints: input.gstRateBasisPoints,
    defaultMarkupBasisPoints: input.defaultMarkupBasisPoints,
    depositBasisPoints,
    depositItemTypes,
    lines: normalizedLines,
  };
  const inputHash = createHash("sha256").update(stableStringify(inputSnapshot)).digest("hex");
  const subtotal = results.reduce((sum, line) => sum + BigInt(line.lineSellCentsExGst), 0n);
  const gst = results.reduce((sum, line) => sum + BigInt(line.gstCents), 0n);
  const total = subtotal + gst;
  const depositBase = results
    .filter((line) => depositItemTypes.includes(line.itemType))
    .reduce((sum, line) => sum + BigInt(line.lineTotalCentsIncGst), 0n);
  const deposit = divideRoundHalfUp(depositBase * BigInt(depositBasisPoints), BASIS_POINT_SCALE);
  const costComplete = results.every((line) => line.lineCostCentsExGst !== null);
  const totalCost = costComplete
    ? results.reduce((sum, line) => sum + BigInt(line.lineCostCentsExGst!), 0n)
    : null;
  const grossProfit = totalCost === null ? null : subtotal - totalCost;
  const grossMargin = grossProfit === null || subtotal === 0n
    ? null
    : divideRoundHalfUp(grossProfit * BASIS_POINT_SCALE, subtotal);

  const result: PricingResult = {
    calculationVersion: PRICING_ENGINE_VERSION,
    inputHash,
    inputSnapshot: deepFreeze(inputSnapshot),
    lines: deepFreeze(results),
    subtotalCentsExGst: toSafeNumber(subtotal, "subtotal"),
    gstCents: toSafeNumber(gst, "GST"),
    totalCentsIncGst: toSafeNumber(total, "total"),
    depositCentsIncGst: toSafeNumber(deposit, "deposit"),
    totalCostCentsExGst: totalCost === null ? null : toSafeNumber(totalCost, "total cost"),
    grossProfitCentsExGst: grossProfit === null ? null : toSafeNumber(grossProfit, "gross profit"),
    grossMarginBasisPoints: grossMargin === null ? null : toSafeNumber(grossMargin, "gross margin"),
    costStatus: costComplete ? "complete" : "incomplete",
  };

  return deepFreeze(result) as PricingResult;
}
