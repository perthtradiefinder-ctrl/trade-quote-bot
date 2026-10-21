import {
  assertPublicCustomerQuoteBundle,
  buildCustomerResponseLink,
  generateCustomerResponseToken,
  hashCustomerResponseToken,
  type PublicCustomerResponseView,
} from "../../../lib/customer-response.ts";
import { supabase } from "../../lib/supabase";
import { ensureCustomerQuotePdf } from "./customer-quote-export";
import { assertApprovedForCustomerDelivery } from "../quote-desk/approval";

export type PreparedCustomerResponseLink = {
  url: string;
  tokenId: string;
  quoteId: string;
  quoteVersionId: string;
  recipientName: string;
  recipientEmail: string;
  expiresAt: string;
  active: boolean;
};
export type QuoteCustomerResponseEvidence = {
  responseId: string;
  responseType: "accept" | "decline" | "question";
  quoteVersionId: string;
  versionNumber: number;
  responderName: string;
  responderEmail: string;
  question: string | null;
  acceptanceId: string | null;
  recordedAt: string;
};
function fail(error: { message: string } | null): void { if (error) throw new Error(error.message); }

export async function prepareCustomerResponseLink(args: { businessId: string; quoteVersionId: string; recipientName: string; recipientEmail: string }): Promise<PreparedCustomerResponseLink> {
  await assertApprovedForCustomerDelivery(args.businessId, args.quoteVersionId);
  await ensureCustomerQuotePdf(args.businessId, args.quoteVersionId);
  const token = generateCustomerResponseToken();
  const tokenHash = await hashCustomerResponseToken(token);
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.rpc("api_prepare_customer_response_link", {
    p_business_id: args.businessId, p_quote_version_id: args.quoteVersionId, p_idempotency_key: crypto.randomUUID(), p_token_id: crypto.randomUUID(), p_token_hash: tokenHash, p_token_expires_at: expiresAt, p_recipient_name: args.recipientName, p_recipient_email: args.recipientEmail,
  });
  fail(error);
  if (!data) throw new Error("Customer response link could not be created");
  return { ...(data as Omit<PreparedCustomerResponseLink, "url">), url: buildCustomerResponseLink(window.location.origin, token) };
}

export async function listQuoteCustomerResponses(businessId: string, quoteId: string): Promise<QuoteCustomerResponseEvidence[]> {
  const { data, error } = await supabase.rpc("api_list_quote_customer_responses", { p_business_id: businessId, p_quote_id: quoteId });
  fail(error);
  return (Array.isArray(data) ? data : []) as QuoteCustomerResponseEvidence[];
}

async function customerResponseRequest(body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch("/api/customer-response", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({})) as { result?: unknown; error?: string };
  if (!response.ok || payload.result === undefined) throw new Error(payload.error ?? "Customer quote link is unavailable or expired");
  return payload.result;
}

export async function loadPublicCustomerResponse(token: string): Promise<PublicCustomerResponseView> {
  const view = await customerResponseRequest({ action: "view", token }) as PublicCustomerResponseView;
  assertPublicCustomerQuoteBundle(view.bundle);
  return view;
}

export async function loadPublicQuoteAsset(token: string, assetKind: "before" | "concept" | "logo"): Promise<string> {
  const response = await fetch("/api/customer-quote-asset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, assetKind }) });
  if (!response.ok) throw new Error("Customer quote image is unavailable");
  const blob = await response.blob();
  if (!blob.type.startsWith("image/") || blob.size < 1) throw new Error("Customer quote image is unavailable");
  return URL.createObjectURL(blob);
}

export function loadPublicQuoteVisualAsset(token: string, assetKind: "before" | "concept"): Promise<string> {
  return loadPublicQuoteAsset(token, assetKind);
}

export async function submitPublicCustomerResponse(args: { token: string; responseType: "accept" | "decline" | "question"; responderName: string; responderEmail: string; question?: string; idempotencyKey: string }): Promise<{ responseId: string; responseType: "accept" | "decline" | "question"; quoteVersionId: string; acceptanceId: string | null; recordedAt: string; duplicate: boolean }> {
  return await customerResponseRequest({ action: "respond", token: args.token, idempotencyKey: args.idempotencyKey, responseType: args.responseType, responderName: args.responderName, responderEmail: args.responderEmail, question: args.question ?? null }) as { responseId: string; responseType: "accept" | "decline" | "question"; quoteVersionId: string; acceptanceId: string | null; recordedAt: string; duplicate: boolean };
}


export type ManualQuoteHandoff = {
  handoffId: string;
  quoteVersionId: string;
  channel: "email" | "sms" | "messaging" | "in_person";
  recordedAt: string;
};

export async function recordManualQuoteHandoff(args: {
  businessId: string;
  responseTokenId: string;
  quoteVersionId: string;
  channel: ManualQuoteHandoff["channel"];
}): Promise<ManualQuoteHandoff> {
  await assertApprovedForCustomerDelivery(args.businessId, args.quoteVersionId);
  const { data, error } = await supabase.rpc("api_record_manual_quote_handoff", {
    p_business_id: args.businessId,
    p_response_token_id: args.responseTokenId,
    p_channel: args.channel,
  });
  if (error || !data) throw new Error(error?.message ?? "Manual quote handoff could not be recorded");
  const result = data as ManualQuoteHandoff;
  if (result.quoteVersionId !== args.quoteVersionId) {
    throw new Error("Manual quote handoff did not match the approved version");
  }
  return result;
}


export type QuoteManualHandoffEvidence = {
  id: string;
  channel: "email" | "sms" | "messaging" | "in_person";
  quote_version_id: string;
  recorded_at: string;
};

export async function listQuoteManualHandoffs(
  businessId: string,
  quoteId: string,
): Promise<QuoteManualHandoffEvidence[]> {
  const { data, error } = await supabase.from("quote_manual_handoffs")
    .select("id,channel,quote_version_id,recorded_at")
    .eq("business_id", businessId)
    .eq("quote_id", quoteId)
    .order("recorded_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as QuoteManualHandoffEvidence[];
}
