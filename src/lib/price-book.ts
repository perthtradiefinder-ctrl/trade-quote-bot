import { supabase } from "./supabase";

export type PriceBookItemWrite = {
  itemId?: string;
  itemCode: string;
  itemName: string;
  description?: string;
  itemType: "material" | "labour" | "equipment" | "subcontractor" | "disposal" | "fee";
  unitCode: "each" | "m" | "m2" | "m3" | "kg" | "tonne" | "hour" | "day" | "fixed";
  unitCostCentsExGst: number;
  unitSellCentsExGst: number | null;
  gstApplicable: boolean;
  defaultWasteBasisPoints: number;
  supplierName?: string;
  supplierSku?: string;
  matchAliases: string[];
  isActive: boolean;
};

export type PriceBookItemEdit = {
  id: string;
  item_code: string;
  item_name: string;
  description: string | null;
  item_type: PriceBookItemWrite["itemType"];
  unit_code: PriceBookItemWrite["unitCode"];
  unit_cost_cents_ex_gst: number;
  unit_sell_cents_ex_gst: number | null;
  gst_applicable: boolean;
  default_waste_basis_points: number;
  supplier_name: string | null;
  supplier_sku: string | null;
  match_aliases: string[];
  is_active: boolean;
};

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export function audStringToCents(value: string): number {
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error("AUD rate must have no more than two decimal places");
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("AUD rate is too large");
  return Number(cents);
}

export function percentStringToBasisPoints(value: string): number {
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error("Percentage must have no more than two decimal places");
  const basisPoints = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) throw new Error("Waste must be between 0% and 100%");
  return basisPoints;
}

export function centsToAudInput(cents: number | null): string {
  if (cents === null) return "";
  const whole = Math.floor(cents / 100);
  return `${whole}.${String(cents % 100).padStart(2, "0")}`;
}

export function basisPointsToPercentInput(value: number): string {
  const whole = Math.floor(value / 100);
  const fraction = String(value % 100).padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function parseMatchAliases(value: string): string[] {
  return [...new Set(value.split(/[\n,]+/).map((alias) => alias.trim().toLowerCase()).filter((alias) => alias.length >= 2 && alias.length <= 80))].slice(0, 50);
}

export async function getPriceBookItemForEdit(businessId: string, itemId: string): Promise<PriceBookItemEdit> {
  const { data, error } = await supabase.from("price_book_items")
    .select("id, item_code, item_name, description, item_type, unit_code, unit_cost_cents_ex_gst, unit_sell_cents_ex_gst, gst_applicable, default_waste_basis_points, supplier_name, supplier_sku, match_aliases, is_active")
    .eq("business_id", businessId)
    .eq("id", itemId)
    .single();
  fail(error);
  if (!data) throw new Error("Price-book item is unavailable");
  return {
    ...data,
    match_aliases: Array.isArray(data.match_aliases) ? data.match_aliases.filter((alias): alias is string => typeof alias === "string") : [],
    unit_cost_cents_ex_gst: Number(data.unit_cost_cents_ex_gst),
    unit_sell_cents_ex_gst: data.unit_sell_cents_ex_gst === null ? null : Number(data.unit_sell_cents_ex_gst),
  } as PriceBookItemEdit;
}

export async function upsertPriceBookItem(businessId: string, item: PriceBookItemWrite): Promise<string> {
  const { data, error } = await supabase.rpc("upsert_price_book_item_v2", {
    p_business_id: businessId,
    p_item_code: item.itemCode,
    p_item_name: item.itemName,
    p_item_type: item.itemType,
    p_unit_code: item.unitCode,
    p_unit_cost_cents_ex_gst: item.unitCostCentsExGst,
    p_match_aliases: item.matchAliases,
    p_unit_sell_cents_ex_gst: item.unitSellCentsExGst,
    p_item_id: item.itemId ?? null,
    p_category_id: null,
    p_description: item.description?.trim() || null,
    p_gst_applicable: item.gstApplicable,
    p_default_waste_basis_points: item.defaultWasteBasisPoints,
    p_supplier_name: item.supplierName?.trim() || null,
    p_supplier_sku: item.supplierSku?.trim() || null,
    p_is_active: item.isActive,
  });
  fail(error);
  return String(data);
}
