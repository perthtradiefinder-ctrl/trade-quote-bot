import { readQuoteBuilderDraft } from "../features/quotes/presentation";
import { supabase } from "./supabase";
import type {
  BusinessProfile,
  Customer,
  Job,
  JobMakeover,
  PriceBookItem,
  PricingCalculation,
  PricingInput,
  PricingSettings,
  QuotePresentation,
  QuoteSummary,
} from "./types";

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export type JobIntakeSuggestion = {
  serviceType: string | null;
  areaM2: number | null;
  excavationAreaM2?: number | null;
  existingPaversRemovalAreaM2?: number | null;
  excavationDepthMm: number | null;
  baseDepthMm: number | null;
  beddingDepthMm: number | null;
  edgingM: number | null;
  accessNotes: string | null;
  materialNotes: string | null;
  demolitionNotes: string | null;
  otherNotes: string[];
  requiresConfirmation: string[];
};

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

export async function uploadJobPhoto(args: {
  businessId: string;
  jobId: string;
  blob: Blob;
  originalFilename: string;
}): Promise<{ fileId: string; jobId: string; fileKind: string; objectPath: string }> {
  if (!/^image\/(jpeg|png|webp)$/i.test(args.blob.type)) throw new Error("Use a JPEG, PNG or WebP photo");
  if (args.blob.size < 1 || args.blob.size > 10 * 1024 * 1024) throw new Error("Photo must be under 10 MB");
  const extension = args.blob.type === "image/png" ? "png" : args.blob.type === "image/webp" ? "webp" : "jpg";
  const objectPath = `${args.businessId}/${args.jobId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from("quickquote-job-files").upload(objectPath, args.blob, {
    cacheControl: "3600",
    contentType: args.blob.type,
    upsert: false,
  });
  fail(uploadError);
  const { data, error } = await supabase.rpc("api_register_job_file", {
    p_business_id: args.businessId,
    p_job_id: args.jobId,
    p_object_path: objectPath,
    p_original_filename: args.originalFilename.slice(0, 240) || `site-photo.${extension}`,
    p_mime_type: args.blob.type,
    p_size_bytes: args.blob.size,
  });
  fail(error);
  return { ...(data as { fileId: string; jobId: string; fileKind: string }), objectPath };
}

export async function approveJobMakeover(args: {
  businessId: string;
  jobId: string;
  sourceBlob: Blob;
  conceptBlob: Blob;
  visualSpec: Record<string, unknown>;
}): Promise<{ makeoverId: string; approvedAt: string }> {
  const [source, concept] = await Promise.all([
    uploadJobPhoto({ businessId: args.businessId, jobId: args.jobId, blob: args.sourceBlob, originalFilename: "makeover-before.jpg" }),
    uploadJobPhoto({ businessId: args.businessId, jobId: args.jobId, blob: args.conceptBlob, originalFilename: "makeover-approved.png" }),
  ]);
  const { data, error } = await supabase.rpc("api_approve_job_makeover", {
    p_business_id: args.businessId,
    p_job_id: args.jobId,
    p_source_job_file_id: source.fileId,
    p_concept_job_file_id: concept.fileId,
    p_visual_spec: args.visualSpec,
  });
  fail(error);
  return data as { makeoverId: string; approvedAt: string };
}

export async function listApprovedJobMakeovers(businessId: string, jobId: string): Promise<JobMakeover[]> {
  const { data, error } = await supabase.from("job_makeovers")
    .select("id, business_id, job_id, source_job_file_id, concept_job_file_id, visual_spec, approved_at")
    .eq("business_id", businessId)
    .eq("job_id", jobId)
    .order("approved_at", { ascending: false });
  fail(error);
  return (data ?? []) as JobMakeover[];
}

export async function uploadBrandLogo(args: { businessId: string; blob: Blob }): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/i.test(args.blob.type)) throw new Error("Use a PNG, JPG, WebP or SVG logo");
  if (args.blob.size < 1 || args.blob.size > 5 * 1024 * 1024) throw new Error("Logo must be under 5 MB");
  const extension = args.blob.type === "image/svg+xml" ? "svg" : args.blob.type === "image/png" ? "png" : args.blob.type === "image/webp" ? "webp" : "jpg";
  const objectPath = `${args.businessId}/logo-${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("makquote-brand-assets").upload(objectPath, args.blob, {
    cacheControl: "3600",
    contentType: args.blob.type,
    upsert: false,
  });
  fail(error);
  return objectPath;
}

export async function saveBusinessBranding(args: {
  businessId: string;
  primaryColor: string;
  accentColor: string;
  tagline?: string;
  logoStoragePath?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc("api_update_business_branding", {
    p_business_id: args.businessId,
    p_primary_color: args.primaryColor,
    p_accent_color: args.accentColor,
    p_tagline: args.tagline ?? null,
    p_logo_storage_path: args.logoStoragePath ?? null,
  });
  fail(error);
}

export async function extractJobIntake(args: { businessId: string; text: string; images: string[] }): Promise<JobIntakeSuggestion> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  fail(sessionError);
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error("Sign in again to use AI job intake");
  const response = await fetch("/api/extract-job", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ businessId: args.businessId, text: args.text, images: args.images.slice(0, 3) }),
  });
  const body = await response.json().catch(() => ({})) as { result?: JobIntakeSuggestion; error?: string };
  if (!response.ok || !body.result) throw new Error(body.error || "AI extraction failed");
  return body.result;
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

export async function loadBusinessPricingContext(businessId: string): Promise<{ profile: BusinessProfile; settings: PricingSettings }> {
  const [profileResult, settingsResult] = await Promise.all([
    supabase.from("business_profiles")
      .select("business_id, legal_name, abn, contact_name, contact_email, contact_phone, address_line_1, address_line_2, suburb, state, postcode, website, gst_registered, gst_rate_basis_points, currency_code, default_quote_valid_days, quote_number_prefix, payment_terms, logo_storage_path, brand_primary_color, brand_accent_color, brand_tagline")
      .eq("business_id", businessId)
      .single(),
    supabase.from("business_pricing_settings")
      .select("business_id, default_markup_basis_points, material_deposit_basis_points, base_order_factor_basis_points, base_loose_density_t_per_m3, bedding_order_factor_basis_points, default_paver_waste_basis_points, edging_sand_shovels_per_10m, edging_shovel_litres, edging_cement_bags_per_10m, edging_cement_bag_kg")
      .eq("business_id", businessId)
      .maybeSingle(),
  ]);
  fail(profileResult.error);
  fail(settingsResult.error);
  const rawSettings = settingsResult.data ?? {
    business_id: businessId,
    default_markup_basis_points: 3000,
    material_deposit_basis_points: 0,
    base_order_factor_basis_points: 12000,
    base_loose_density_t_per_m3: 1.8,
    bedding_order_factor_basis_points: 11000,
    default_paver_waste_basis_points: 500,
    edging_sand_shovels_per_10m: 16,
    edging_shovel_litres: 6,
    edging_cement_bags_per_10m: 1,
    edging_cement_bag_kg: 20,
  };
  return {
    profile: profileResult.data as BusinessProfile,
    settings: {
      ...rawSettings,
      base_loose_density_t_per_m3: Number(rawSettings.base_loose_density_t_per_m3),
      edging_sand_shovels_per_10m: Number(rawSettings.edging_sand_shovels_per_10m),
      edging_shovel_litres: Number(rawSettings.edging_shovel_litres),
      edging_cement_bags_per_10m: Number(rawSettings.edging_cement_bags_per_10m),
      edging_cement_bag_kg: Number(rawSettings.edging_cement_bag_kg),
    } as PricingSettings,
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
  presentation?: QuotePresentation;
  makeoverId?: string | null;
}): Promise<{ quoteId: string; quoteNumber: number; versionId: string; versionNumber: number }> {
  const builderDraft = readQuoteBuilderDraft(args.jobId);
  const presentation = args.presentation ?? builderDraft.presentation;
  const makeoverId = args.makeoverId === undefined ? builderDraft.makeoverId : args.makeoverId;
  const { data, error } = await supabase.rpc("api_create_quote_version_v3", {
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
      presentation,
      makeoverId,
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
