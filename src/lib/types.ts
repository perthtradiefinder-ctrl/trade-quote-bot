export type Customer = {
  id: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  status: string;
  updated_at: string;
};

export type Job = {
  id: string;
  customer_id: string;
  label: string;
  description: string | null;
  status: string;
  address_line_1: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  site_notes: string | null;
  updated_at: string;
};

export type QuoteSummary = {
  id: string;
  job_id: string;
  quote_number: number;
  status: string;
  current_version_number: number;
  accepted_at: string | null;
  updated_at: string;
};

export type PriceBookItem = {
  id: string;
  current_version: number;
  item_code: string;
  item_name: string;
  description: string | null;
  item_type: string;
  unit_code: string;
  unit_cost_cents_ex_gst: number;
  unit_sell_cents_ex_gst: number | null;
  gst_applicable: boolean;
  default_waste_basis_points: number;
  supplier_name: string | null;
  is_active: boolean;
};

export type BusinessProfile = {
  business_id: string;
  legal_name: string;
  abn: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address_line_1?: string | null;
  address_line_2?: string | null;
  suburb?: string | null;
  state?: string | null;
  postcode?: string | null;
  website?: string | null;
  gst_registered: boolean;
  gst_rate_basis_points: number;
  currency_code: string;
  default_quote_valid_days: number;
  quote_number_prefix: string;
  payment_terms: string | null;
  logo_storage_path?: string | null;
  brand_primary_color?: string;
  brand_accent_color?: string;
  brand_tagline?: string | null;
};

export type JobMakeover = {
  id: string;
  business_id: string;
  job_id: string;
  source_job_file_id: string;
  concept_job_file_id: string;
  visual_spec: Record<string, unknown>;
  approved_at: string;
};

export type QuotePresentation = {
  includeHeroImage: boolean;
  includeBeforePhoto: boolean;
  includeProjectDetails: boolean;
  includeSelectedProducts: boolean;
  includeScope: boolean;
  includeInclusions: boolean;
  includeExclusions: boolean;
  includeQuoteSummary: boolean;
  includeTerms: boolean;
  includeCustomNotes: boolean;
  showSubtotalExGst: boolean;
  showGst: boolean;
  showDepositAndBalance: boolean;
  customNotes?: string;
};

export type PricingSettings = {
  business_id: string;
  default_markup_basis_points: number;
  material_deposit_basis_points: number;
  base_order_factor_basis_points: number;
  base_loose_density_t_per_m3: number;
  bedding_order_factor_basis_points: number;
  default_paver_waste_basis_points: number;
  edging_sand_shovels_per_10m: number;
  edging_shovel_litres: number;
  edging_cement_bags_per_10m: number;
  edging_cement_bag_kg: number;
};

export type PricingLineInput = {
  lineId: string;
  itemCode: string;
  itemName: string;
  itemType: string;
  unitCode: string;
  quantity: string;
  pricingMode: "fixed_sell" | "cost_plus";
  unitCostCentsExGst: number | null;
  unitSellCentsExGst: number | null;
  wasteBasisPoints: number;
  markupBasisPoints: number | null;
  gstApplicable: boolean;
  source: { kind: "price_book_item_version"; itemId: string; version: number };
};

export type PricingInput = {
  businessId: string;
  currencyCode: "AUD";
  gstRegistered: boolean;
  gstRateBasisPoints: number;
  defaultMarkupBasisPoints: number;
  depositBasisPoints: number;
  depositItemTypes: string[];
  lines: PricingLineInput[];
};

export type PricingCalculation = {
  calculationVersion: "pricing-v2";
  inputHash: string;
  inputSnapshot: PricingInput;
  lines: Array<PricingLineInput & {
    quantityMicrounits: string;
    costQuantityMicrounits: string;
    lineCostCentsExGst: number | null;
    lineSellCentsExGst: number;
    gstCents: number;
    lineTotalCentsIncGst: number;
  }>;
  subtotalCentsExGst: number;
  gstCents: number;
  totalCentsIncGst: number;
  depositCentsIncGst: number;
  totalCostCentsExGst: number | null;
  grossProfitCentsExGst: number | null;
  grossMarginBasisPoints: number | null;
  costStatus: "complete" | "incomplete";
};
