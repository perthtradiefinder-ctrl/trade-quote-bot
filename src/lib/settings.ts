import { supabase } from "./supabase";

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export async function savePricingSettings(args: {
  businessId: string;
  defaultMarkupBasisPoints: number;
  materialDepositBasisPoints: number;
}): Promise<void> {
  const { error } = await supabase.rpc("upsert_business_pricing_settings", {
    p_business_id: args.businessId,
    p_default_markup_basis_points: args.defaultMarkupBasisPoints,
    p_material_deposit_basis_points: args.materialDepositBasisPoints,
  });
  fail(error);
}
