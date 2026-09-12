import { supabase } from "../../lib/supabase";

export type XeroStatus = {
  status: "connected" | "reconnect_required" | "disconnected";
  tenantId?: string | null;
  tenantName?: string | null;
  connectedAt?: string | null;
  lastErrorCode?: string | null;
  lastErrorAt?: string | null;
  settings?: {
    revenueAccountCode: string;
    gstTaxType: string;
    gstFreeTaxType: string;
    invoiceDueDays: number;
  } | null;
};

export type XeroSyncCandidate = {
  quoteVersionId: string;
  quoteNumber: number;
  versionNumber: number;
  customerName: string;
  jobLabel: string;
  acceptedAt: string;
  totalCentsIncGst: number;
  syncStatus: "ready" | "pending" | "running" | "failed" | "succeeded";
  errorCode?: string | null;
  retryAfter?: string | null;
  xeroInvoiceId?: string | null;
  xeroInvoiceNumber?: string | null;
};

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function bearerToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in again and retry");
  return token;
}

async function xeroAction(body: Record<string, unknown>): Promise<any> {
  const token = await bearerToken();
  const response = await fetch("/api/xero", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({})) as { error?: string; [key: string]: unknown };
  if (!response.ok) throw new Error(payload.error || "Xero request failed");
  return payload;
}

export async function loadXeroStatus(businessId: string): Promise<XeroStatus> {
  const { data, error } = await supabase.rpc("api_get_xero_status", { p_business_id: businessId });
  if (error) throw error;
  return (data ?? { status: "disconnected" }) as XeroStatus;
}

export async function loadXeroSyncCandidates(businessId: string): Promise<XeroSyncCandidate[]> {
  const { data, error } = await supabase.rpc("api_list_xero_sync_candidates", { p_business_id: businessId });
  if (error) throw error;
  return Array.isArray(data) ? data as XeroSyncCandidate[] : [];
}

export async function beginXeroConnection(businessId: string): Promise<void> {
  const payload = await xeroAction({ action: "start", businessId }) as { authorizationUrl?: unknown };
  const authorizationUrl = typeof payload.authorizationUrl === "string" ? payload.authorizationUrl : "";
  if (!authorizationUrl.startsWith("https://login.xero.com/")) throw new Error("Xero authorization URL is invalid");
  window.location.assign(authorizationUrl);
}

export async function syncAcceptedQuoteToXero(businessId: string, quoteVersionId: string): Promise<void> {
  try {
    await xeroAction({
      action: "sync",
      businessId,
      quoteVersionId,
      idempotencyKey: crypto.randomUUID(),
    });
  } catch (cause) {
    throw new Error(messageFrom(cause, "Xero sync failed"));
  }
}
