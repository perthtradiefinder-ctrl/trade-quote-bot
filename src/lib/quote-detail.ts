import { supabase } from "./supabase";
import type { Customer, Job, QuoteSummary } from "./types";

export type QuoteDetail = {
  quote: QuoteSummary;
  job: Job;
  customer: Customer;
  version: {
    id: string;
    version_number: number;
    customer_message: string;
    assumptions: string[];
    exclusions: string[];
    payment_terms_snapshot: string | null;
    valid_until: string | null;
    pricing_calculation_snapshot_id: string;
  };
  pricing: {
    subtotal_cents_ex_gst: number;
    gst_cents: number;
    total_cents_inc_gst: number;
    deposit_cents_inc_gst: number;
    total_cost_cents_ex_gst: number | null;
    gross_profit_cents_ex_gst: number | null;
    gross_margin_basis_points: number | null;
  };
  lines: Array<{
    line_number: number;
    item_name: string;
    item_type: string;
    unit_code: string;
    quantity: string;
    line_sell_cents_ex_gst: number;
    gst_cents: number;
    line_total_cents_inc_gst: number;
  }>;
};

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export async function loadQuoteDetail(businessId: string, quoteId: string): Promise<QuoteDetail> {
  const { data: quoteRow, error: quoteError } = await supabase.from("quotes")
    .select("id, job_id, quote_number, status, current_version_number, accepted_at, updated_at")
    .eq("business_id", businessId).eq("id", quoteId).single();
  fail(quoteError);
  if (!quoteRow) throw new Error("Quote not found");
  const quote = { ...quoteRow, quote_number: Number(quoteRow.quote_number) } as QuoteSummary;

  const { data: versionRow, error: versionError } = await supabase.from("quote_versions")
    .select("id, version_number, customer_message, assumptions, payment_terms_snapshot, valid_until, pricing_calculation_snapshot_id")
    .eq("business_id", businessId).eq("quote_id", quoteId).eq("version_number", quote.current_version_number).single();
  fail(versionError);
  if (!versionRow) throw new Error("Quote version not found");

  const [jobResult, pricingResult, linesResult, exclusionsResult] = await Promise.all([
    supabase.from("jobs").select("id, customer_id, label, description, status, address_line_1, suburb, state, postcode, site_notes, updated_at").eq("business_id", businessId).eq("id", quote.job_id).single(),
    supabase.from("pricing_calculation_snapshots").select("subtotal_cents_ex_gst, gst_cents, total_cents_inc_gst, deposit_cents_inc_gst, total_cost_cents_ex_gst, gross_profit_cents_ex_gst, gross_margin_basis_points").eq("business_id", businessId).eq("id", versionRow.pricing_calculation_snapshot_id).single(),
    supabase.from("quote_version_lines").select("line_number, item_name, item_type, unit_code, quantity, line_sell_cents_ex_gst, gst_cents, line_total_cents_inc_gst").eq("business_id", businessId).eq("quote_version_id", versionRow.id).order("line_number"),
    supabase.from("quote_version_exclusions").select("exclusions").eq("business_id", businessId).eq("quote_version_id", versionRow.id).maybeSingle(),
  ]);
  fail(jobResult.error);
  fail(pricingResult.error);
  fail(linesResult.error);
  fail(exclusionsResult.error);
  if (!jobResult.data) throw new Error("Job not found");
  if (!pricingResult.data) throw new Error("Pricing snapshot not found");

  const job = jobResult.data as Job;
  const { data: customerRow, error: customerError } = await supabase.from("customers")
    .select("id, display_name, email, phone, status, updated_at")
    .eq("business_id", businessId).eq("id", job.customer_id).single();
  fail(customerError);
  if (!customerRow) throw new Error("Customer not found");

  const pricing = pricingResult.data;
  return {
    quote,
    job,
    customer: customerRow as Customer,
    version: {
      ...versionRow,
      assumptions: Array.isArray(versionRow.assumptions) ? versionRow.assumptions as string[] : [],
      exclusions: Array.isArray(exclusionsResult.data?.exclusions) ? exclusionsResult.data.exclusions as string[] : [],
    },
    pricing: {
      subtotal_cents_ex_gst: Number(pricing.subtotal_cents_ex_gst),
      gst_cents: Number(pricing.gst_cents),
      total_cents_inc_gst: Number(pricing.total_cents_inc_gst),
      deposit_cents_inc_gst: Number(pricing.deposit_cents_inc_gst),
      total_cost_cents_ex_gst: pricing.total_cost_cents_ex_gst === null ? null : Number(pricing.total_cost_cents_ex_gst),
      gross_profit_cents_ex_gst: pricing.gross_profit_cents_ex_gst === null ? null : Number(pricing.gross_profit_cents_ex_gst),
      gross_margin_basis_points: pricing.gross_margin_basis_points,
    },
    lines: (linesResult.data ?? []).map((line) => ({
      ...line,
      quantity: String(line.quantity),
      line_sell_cents_ex_gst: Number(line.line_sell_cents_ex_gst),
      gst_cents: Number(line.gst_cents),
      line_total_cents_inc_gst: Number(line.line_total_cents_inc_gst),
    })),
  } as QuoteDetail;
}
