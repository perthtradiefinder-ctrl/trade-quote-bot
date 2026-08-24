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

export async function saveBusinessProfile(args: {
  businessId: string;
  legalName: string;
  abn: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  gstRegistered: boolean;
  gstRateBasisPoints: number;
  defaultQuoteValidDays: number;
  quoteNumberPrefix: string;
  paymentTerms: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc("upsert_business_profile", {
    p_business_id: args.businessId,
    p_legal_name: args.legalName,
    p_abn: args.abn,
    p_contact_name: args.contactName,
    p_contact_email: args.contactEmail,
    p_contact_phone: args.contactPhone,
    p_address_line_1: null,
    p_address_line_2: null,
    p_suburb: null,
    p_state: null,
    p_postcode: null,
    p_website: null,
    p_gst_registered: args.gstRegistered,
    p_gst_rate_basis_points: args.gstRateBasisPoints,
    p_default_quote_valid_days: args.defaultQuoteValidDays,
    p_quote_number_prefix: args.quoteNumberPrefix,
    p_payment_terms: args.paymentTerms,
    p_logo_storage_path: null,
  });
  fail(error);
}
