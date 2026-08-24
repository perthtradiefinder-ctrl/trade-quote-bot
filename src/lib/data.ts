import { supabase } from "./supabase";
import type {
  BusinessProfile,
  Customer,
  Job,
  PriceBookItem,
  PricingCalculation,
  PricingInput,
  PricingSettings,
  QuoteSummary,
} from "./types";

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export async function listCustomers(businessId: string): Promise<Customer[]> {
  const { data, error } = await supabase.from("customers")
    .select("id, display_name, email, phone, status, updated_at")
    .eq("business_id", businessId)
    .order("display_name");
  fail(error);
  return (data ?? []) as Customer[];
}

export async function upsertCustomer(
  businessId: string,
  customer: { id?: string; displayName: string; email?: string; phone?: string; status?: string },
): Promise<{ customerId: string; created: boolean }> {
  const { data, error } = await supabase.rpc("api_upsert_customer", {
    p_business_id: businessId,
    p_idempotency_key: crypto.randomUUID(),
    p_customer: customer,
  });
  fail(error);
  return data as { customerId: string; created: boolean };
}

export async function listJobs(businessId: string): Promise<Job[]> {
  const { data, error } = await supabase.from("jobs")
    .select("id, customer_id, label, description, status, address_line_1, suburb, state, postcode, site_notes, updated_at")
    .eq("business_id", businessId)
    .order("updated_at", { ascending: false });
  fail(error);
  return (data ?? []) as Job[];
}

export async function upsertJob(
  businessId: string,
  job: {
    id?: string;
    customerId: string;
    label: string;
    description?: string;
    status?: string;
    addressLine1?: string;
    suburb?: string;
    state?: string;
    postcode?: string;
    siteNotes?: string;
  },
): Promise<{ jobId: string; created: boolean }> {
  const { data, error } = await supabase.rpc("api_upsert_job", {
    p_business_id: businessId,
    p_idempotency_key: crypto.randomUUID(),
    p_job: job,
  });
  fail(error);
  return data as { jobId: string; created: boolean };
}

export async function listQuotes(businessId: string): Promise<QuoteSummary[]> {
  const { data, error } = await supabase.from("quotes")
    .select("id, job_id, quote_number, status, current_version_number, accepted_at, updated_at")
    .eq("business_id", businessId)
    .order("updated_at", { ascending: false });
  fail(error);
  return (data ?? []).map((row) => ({ ...row, quote_number: Number(row.quote_number) })) as QuoteSummary[];
}

export async function getQuote(businessId: string, quoteId: string): Promise<QuoteSummary | null> {
  const { data, error } = await supabase.from("quotes")
    .select("id, job_id, quote_number, status, current_version_number, accepted_at, updated_at")
    .eq("business_id", businessId)
    .eq("id", quoteId)
    .maybeSingle();
  fail(error);
  return data ? ({ ...data, quote_number: Number(data.quote_number) } as QuoteSummary) : null;
}

export async function listPriceBookItems(businessId: string): Promise<PriceBookItem[]> {
  const { data, error } = await supabase.from("price_book_items")
    .select("id, current_version, item_code, item_name, description, item_type, unit_code, unit_cost_cents_ex_gst, unit_sell_cents_ex_gst, gst_applicable, default_waste_basis_points, supplier_name, is_active")
    .eq("business_id", businessId)
    .eq("is_active", true)
    .order("item_type")
    .order("item_name");
  fail(error);
  return (data ?? []).map((row) => ({
    ...row,
    unit_cost_cents_ex_gst: Number(row.unit_cost_cents_ex_gst),
    unit_sell_cents_ex_gst: row.unit_sell_cents_ex_gst === null ? null : Number(row.unit_sell_cents_ex_gst),
  })) as PriceBookItem[];
}

export async function loadBusinessPricingContext(businessId: string): Promise<{
  profile: BusinessProfile;
  settings: PricingSettings;
}> {
  const [profileResult, settingsResult] = await Promise.all([
    supabase.from("business_profiles")
      .select("business_id, legal_name, abn, contact_name, contact_email, contact_phone, gst_registered, gst_rate_basis_points, currency_code, default_quote_valid_days, quote_number_prefix, payment_terms")
      .eq("business_id", businessId)
      .single(),
    supabase.from("business_pricing_settings")
      .select("business_id, default_markup_basis_points, material_deposit_basis_points")
      .eq("business_id", businessId)
      .maybeSingle(),
  ]);
  fail(profileResult.error);
  fail(settingsResult.error);
  return {
    profile: profileResult.data as BusinessProfile,
    settings: (settingsResult.data ?? {
      business_id: businessId,
      default_markup_basis_points: 3000,
      material_deposit_basis_points: 0,
    }) as PricingSettings,
  };
}

export async function calculateQuote(input: PricingInput): Promise<PricingCalculation> {
  const response = await fetch("/api/calculate-quote", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "Pricing calculation failed");
  return body as PricingCalculation;
}

export async function createQuoteVersion(args: {
  businessId: string;
  customerId: string;
  jobId: string;
  calculation: PricingCalculation;
  customerMessage: string;
  assumptions: string[];
  exclusions: string[];
  internalNotes: string[];
  confirmationItems: string[];
  paymentTerms?: string | null;
  validUntil?: string | null;
}): Promise<{ quoteId: string; quoteNumber: number; versionId: string; versionNumber: number }> {
  const { data, error } = await supabase.rpc("api_create_quote_version_v2", {
    p_business_id: args.businessId,
    p_idempotency_key: crypto.randomUUID(),
    p_customer_id: args.customerId,
    p_job_id: args.jobId,
    p_calculation: args.calculation,
    p_document: {
      quantitiesConfirmed: true,
      customerMessage: args.customerMessage,
      assumptions: args.assumptions,
      exclusions: args.exclusions,
      internalNotes: args.internalNotes,
      confirmationItems: args.confirmationItems,
      paymentTerms: args.paymentTerms ?? null,
      validUntil: args.validUntil ?? null,
    },
  });
  fail(error);
  return data as { quoteId: string; quoteNumber: number; versionId: string; versionNumber: number };
}

export function formatCents(cents: number | null): string {
  if (cents === null) return "—";
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
}

export function formatBasisPoints(value: number | null): string {
  if (value === null) return "—";
  return `${(value / 100).toFixed(2).replace(/\.00$/, "")}%`;
}
