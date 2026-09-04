import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { groupCustomerQuoteLines, type CustomerQuoteBundle } from "../../lib/customer-quote-pdf.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, private, max-age=0",
  pragma: "no-cache",
};

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
}

function cleanUrl(value: string): string {
  return value.trim().replace(/\/$/, "");
}

function unavailable(status = 404): Response {
  return new Response(JSON.stringify({ error: "This quote link is unavailable" }), { status, headers: jsonHeaders });
}

function customerSafePayload(bundle: CustomerQuoteBundle) {
  return {
    business: {
      displayName: bundle.business.displayName,
      legalName: bundle.business.legalName ?? null,
      abn: bundle.business.abn ?? null,
      contactName: bundle.business.contactName ?? null,
      contactEmail: bundle.business.contactEmail ?? null,
      contactPhone: bundle.business.contactPhone ?? null,
      addressLine1: bundle.business.addressLine1 ?? null,
      addressLine2: bundle.business.addressLine2 ?? null,
      suburb: bundle.business.suburb ?? null,
      state: bundle.business.state ?? null,
      postcode: bundle.business.postcode ?? null,
      website: bundle.business.website ?? null,
    },
    customer: { displayName: bundle.customer.displayName },
    job: {
      label: bundle.job.label,
      addressLine1: bundle.job.addressLine1 ?? null,
      suburb: bundle.job.suburb ?? null,
      state: bundle.job.state ?? null,
      postcode: bundle.job.postcode ?? null,
    },
    quote: {
      quoteNumber: bundle.quote.quoteNumber,
      versionNumber: bundle.quote.versionNumber,
      createdAt: bundle.quote.createdAt,
    },
    document: {
      customerMessage: bundle.document.customerMessage,
      assumptions: Array.isArray(bundle.document.assumptions) ? bundle.document.assumptions : [],
      exclusions: Array.isArray(bundle.document.exclusions) ? bundle.document.exclusions : [],
      paymentTerms: bundle.document.paymentTerms ?? null,
      validUntil: bundle.document.validUntil ?? null,
    },
    calculation: {
      subtotalCentsExGst: Number(bundle.calculation.subtotalCentsExGst),
      gstCents: Number(bundle.calculation.gstCents),
      totalCentsIncGst: Number(bundle.calculation.totalCentsIncGst),
      depositCentsIncGst: Number(bundle.calculation.depositCentsIncGst),
    },
    groups: groupCustomerQuoteLines(bundle),
  };
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...jsonHeaders, allow: "GET" },
    });
  }

  const url = new URL(request.url);
  const rawToken = (url.searchParams.get("token") ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(rawToken)) return unavailable();

  const supabaseUrl = cleanUrl(env("VITE_SUPABASE_URL"));
  const secretKey = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !secretKey) {
    return new Response(JSON.stringify({ error: "Quote access is temporarily unavailable" }), { status: 503, headers: jsonHeaders });
  }

  try {
    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const { data, error } = await adminClient.rpc("api_get_public_quote_by_token", { p_token_hash: tokenHash });
    if (error || !data) return unavailable(error?.code === "42501" ? 410 : 404);

    const result = data as { bundle?: CustomerQuoteBundle; expiresAt?: string; firstViewed?: boolean };
    if (!result.bundle?.pdf?.objectPath || !result.bundle.pdf.bucketId) return unavailable();

    const { data: signed, error: signedError } = await adminClient.storage
      .from(result.bundle.pdf.bucketId)
      .createSignedUrl(result.bundle.pdf.objectPath, 10 * 60, { download: `Quote-${String(result.bundle.quote.quoteNumber)}.pdf` });
    if (signedError || !signed?.signedUrl) return unavailable();

    return new Response(JSON.stringify({
      quote: customerSafePayload(result.bundle),
      expiresAt: result.expiresAt,
      pdfUrl: signed.signedUrl,
    }), { status: 200, headers: jsonHeaders });
  } catch (cause) {
    console.error("QuickQuote public quote read failed", cause instanceof Error ? cause.message : "unknown error");
    return unavailable();
  }
}

export const config = { path: "/api/public-quote" };
