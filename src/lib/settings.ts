import { supabase } from "./supabase";

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export async function savePricingSettings(args: {
  businessId: string;
  defaultMarkupBasisPoints: number;
  materialDepositBasisPoints: number;
  baseOrderFactorBasisPoints: number;
  baseLooseDensityTonnesPerM3: number;
  beddingOrderFactorBasisPoints: number;
}): Promise<void> {
  const { error } = await supabase.rpc("upsert_business_pricing_settings_v2", {
    p_business_id: args.businessId,
    p_default_markup_basis_points: args.defaultMarkupBasisPoints,
    p_material_deposit_basis_points: args.materialDepositBasisPoints,
    p_base_order_factor_basis_points: args.baseOrderFactorBasisPoints,
    p_base_loose_density_t_per_m3: args.baseLooseDensityTonnesPerM3,
    p_bedding_order_factor_basis_points: args.beddingOrderFactorBasisPoints,
  });
  fail(error);
}
