import { supabase } from "../../lib/supabase";
import type { MaterialPurchaseRule } from "./paver-purchasing";

export async function listMaterialPurchaseRules(businessId: string): Promise<MaterialPurchaseRule[]> {
  const { data, error } = await supabase.from("material_purchase_rules")
    .select("business_id, item_id, price_book_version_number, rule_type, measured_unit_code, units_per_pack, units_per_measured_unit, waste_basis_points, supplier_pack_price_cents_inc_gst")
    .eq("business_id", businessId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    ...row,
    price_book_version_number: Number(row.price_book_version_number),
    units_per_pack: Number(row.units_per_pack),
    units_per_measured_unit: Number(row.units_per_measured_unit),
    waste_basis_points: Number(row.waste_basis_points),
    supplier_pack_price_cents_inc_gst: row.supplier_pack_price_cents_inc_gst === null ? null : Number(row.supplier_pack_price_cents_inc_gst),
  })) as MaterialPurchaseRule[];
}
