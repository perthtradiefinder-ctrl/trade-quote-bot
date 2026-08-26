export type MaterialPurchaseRule = {
  business_id: string;
  item_id: string;
  price_book_version_number: number;
  rule_type: "full_pack";
  measured_unit_code: "m2";
  units_per_pack: number;
  units_per_measured_unit: number;
  waste_basis_points: number;
  supplier_pack_price_cents_inc_gst: number | null;
};

export type PaverPurchasePlan = {
  measuredAreaM2: string;
  wasteBasisPoints: number;
  targetAreaM2: string;
  packCoverageM2: string;
  packs: string;
  suppliedAreaM2: string;
};

function parsePositive(value: string, label: string): number {
  if (!/^(0|[1-9][0-9]*)(?:\.[0-9]{1,5})?$/.test(value.trim())) throw new Error(`${label} is invalid`);
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${label} must be greater than zero`);
  return number;
}

function trim(value: number, decimals = 5): string {
  return value.toFixed(decimals).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

export function calculatePaverPurchasePlan(areaM2: string, rule: MaterialPurchaseRule): PaverPurchasePlan {
  const measuredArea = parsePositive(areaM2, "Paving area");
  if (rule.rule_type !== "full_pack") throw new Error("Unsupported paver purchase rule");
  if (!Number.isFinite(rule.units_per_pack) || rule.units_per_pack <= 0) throw new Error("Pack quantity must be greater than zero");
  if (!Number.isFinite(rule.units_per_measured_unit) || rule.units_per_measured_unit <= 0) throw new Error("Pavers per m² must be greater than zero");
  if (!Number.isInteger(rule.waste_basis_points) || rule.waste_basis_points < 0 || rule.waste_basis_points > 10_000) throw new Error("Paver waste is invalid");

  const targetArea = measuredArea * (10_000 + rule.waste_basis_points) / 10_000;
  const coverage = rule.units_per_pack / rule.units_per_measured_unit;
  const packs = Math.ceil(targetArea / coverage);
  const suppliedArea = packs * coverage;

  return {
    measuredAreaM2: trim(measuredArea),
    wasteBasisPoints: rule.waste_basis_points,
    targetAreaM2: trim(targetArea),
    packCoverageM2: trim(coverage),
    packs: String(packs),
    suppliedAreaM2: trim(suppliedArea),
  };
}
