import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Config } from "@netlify/functions";

import {
  decryptXeroToken,
  encryptXeroToken,
  syncAcceptedQuoteWithXero,
  xeroAuthenticationEventId,
  xeroContactNumber,
  xeroInvoiceNumber,
  type XeroContactRecord,
  type XeroInvoiceRecord,
  type XeroSyncClaim,
} from "../../lib/xero.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};

const requiredScopes = ["offline_access", "accounting.contacts", "accounting.invoices"] as const;

class UpstreamError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
  }
}

class RpcError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}

function uuid(value: unknown): string | null {
  const clean = String(value ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clean) ? clean : null;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function userAccessToken(request: Request): string {
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match || match[1].trim().length < 20) throw new RpcError(401, "AUTH_REQUIRED", "Sign in again and retry");
  return match[1].trim();
}

async function rpc(
  supabaseUrl: string,
  apikey: string,
  bearer: string,
  functionName: string,
  body: Record<string, unknown>,
): Promise<any> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey,
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload: any = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!response.ok) throw new RpcError(response.status, String(payload?.code ?? "RPC_ERROR"), String(payload?.message ?? "QuickQuote accounting request failed"));
  return payload;
}

function basicAuth(clientId: string, clientSecret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64")}`;
}

async function exchangeAuthorizationCode(clientId: string, clientSecret: string, code: string, redirectUri: string): Promise<any> {
  const response = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: {
      authorization: basicAuth(clientId, clientSecret),
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new UpstreamError(response.status, "XERO_OAUTH_EXCHANGE", String(payload?.error_description ?? payload?.error ?? "Xero authorization failed"));
  return payload;
}

async function refreshTokens(clientId: string, clientSecret: string, refreshToken: string): Promise<any> {
  const response = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: {
      authorization: basicAuth(clientId, clientSecret),
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new UpstreamError(response.status, "XERO_TOKEN_REFRESH", String(payload?.error_description ?? payload?.error ?? "Xero token refresh failed"));
  return payload;
}

async function getConnections(accessToken: string): Promise<any[]> {
  const eventId = xeroAuthenticationEventId(accessToken);
  const url = new URL("https://api.xero.com/connections");
  if (eventId) url.searchParams.set("authEventId", eventId);
  const response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(payload)) throw new UpstreamError(response.status, "XERO_CONNECTIONS", "Xero organisation could not be identified");
  return payload;
}

function retryAfterSeconds(response: Response): number | null {
  const raw = response.headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(Math.ceil(seconds), 86_400) : null;
}

async function xeroApi(accessToken: string, tenantId: string, path: string, init: RequestInit = {}): Promise<any> {
  const response = await fetch(`https://api.xero.com/api.xro/2.0/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${accessToken}`,
      "xero-tenant-id": tenantId,
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let payload: any = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!response.ok) {
    const message = String(payload?.Message ?? payload?.message ?? payload?.Elements?.[0]?.ValidationErrors?.[0]?.Message ?? `Xero API request failed (${response.status})`);
    throw new UpstreamError(response.status, `XERO_HTTP_${response.status}`, message.slice(0, 300), retryAfterSeconds(response));
  }
  return payload;
}

function firstContact(payload: any): XeroContactRecord | null {
  const contact = Array.isArray(payload?.Contacts) ? payload.Contacts[0] : null;
  return contact?.ContactID ? contact as XeroContactRecord : null;
}

function firstInvoice(payload: any): XeroInvoiceRecord | null {
  const invoice = Array.isArray(payload?.Invoices) ? payload.Invoices[0] : null;
  return invoice?.InvoiceID ? invoice as XeroInvoiceRecord : null;
}

function failureCode(cause: unknown): { code: string; retryAfter: string | null; reconnect: boolean } {
  if (cause instanceof UpstreamError) {
    const reconnect = cause.status === 401 || cause.code === "XERO_TOKEN_REFRESH";
    const transient = cause.status === 429 || cause.status >= 500;
    const wait = cause.retryAfterSeconds ?? (transient ? 60 : 0);
    return {
      code: reconnect ? "XERO_RECONNECT_REQUIRED" : cause.status === 429 ? "XERO_RATE_LIMIT" : cause.status >= 500 ? "XERO_UPSTREAM" : "XERO_VALIDATION",
      retryAfter: wait > 0 ? new Date(Date.now() + wait * 1000).toISOString() : null,
      reconnect,
    };
  }
  const message = cause instanceof Error ? cause.message : "";
  return {
    code: /totals|reconcile/i.test(message) ? "XERO_TOTAL_MISMATCH" : "XERO_SYNC_FAILED",
    retryAfter: null,
    reconnect: false,
  };
}

async function handleStart(request: Request, body: Record<string, unknown>): Promise<Response> {
  const businessId = uuid(body.businessId);
  if (!businessId) return json(400, { error: "Business is invalid" });

  const supabaseUrl = env("VITE_SUPABASE_URL").replace(/\/$/, "");
  const publishableKey = env("VITE_SUPABASE_PUBLISHABLE_KEY");
  const clientId = env("XERO_CLIENT_ID");
  const clientSecret = env("XERO_CLIENT_SECRET");
  const redirectUri = env("XERO_REDIRECT_URI");
  const encryptionKey = env("XERO_TOKEN_ENCRYPTION_KEY");
  if (!supabaseUrl || !publishableKey || !clientId || !clientSecret || !redirectUri || !encryptionKey) {
    return json(503, { error: "Xero is not configured yet" });
  }
  if (!/^https:\/\//.test(redirectUri)) return json(503, { error: "Xero redirect configuration is invalid" });

  const accessToken = userAccessToken(request);
  const state = randomBytes(32).toString("base64url");
  await rpc(supabaseUrl, publishableKey, accessToken, "api_prepare_xero_oauth", {
    p_business_id: businessId,
    p_state_hash: sha256(state),
    p_redirect_uri: redirectUri,
  });

  const authorize = new URL("https://login.xero.com/identity/connect/authorize");
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("scope", requiredScopes.join(" "));
  authorize.searchParams.set("state", state);
  return json(200, { authorizationUrl: authorize.toString() });
}

async function handleCallback(request: Request): Promise<Response> {
  const requestUrl = new URL(request.url);
  const redirectUri = env("XERO_REDIRECT_URI");
  let appOrigin = "https://quickquote-paving-hardscapes.netlify.app";
  try { appOrigin = new URL(redirectUri).origin; } catch { /* configuration error is handled below */ }
  const finish = (result: string) => redirect(`${appOrigin}/settings?xero=${encodeURIComponent(result)}`);

  const error = requestUrl.searchParams.get("error");
  if (error) return finish("denied");
  const code = requestUrl.searchParams.get("code")?.trim() ?? "";
  const state = requestUrl.searchParams.get("state")?.trim() ?? "";
  if (!code || state.length < 32) return finish("invalid");

  const supabaseUrl = env("VITE_SUPABASE_URL").replace(/\/$/, "");
  const serviceKey = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY");
  const clientId = env("XERO_CLIENT_ID");
  const clientSecret = env("XERO_CLIENT_SECRET");
  const encryptionKey = env("XERO_TOKEN_ENCRYPTION_KEY");
  if (!supabaseUrl || !serviceKey || !clientId || !clientSecret || !redirectUri || !encryptionKey) return finish("not-configured");

  try {
    const claimed = await rpc(supabaseUrl, serviceKey, serviceKey, "service_claim_xero_oauth_state", { p_state_hash: sha256(state) }) as {
      businessId: string; userId: string; redirectUri: string;
    };
    if (claimed.redirectUri !== redirectUri) throw new Error("Xero redirect URI changed during authorization");

    const token = await exchangeAuthorizationCode(clientId, clientSecret, code, redirectUri);
    const accessToken = String(token.access_token ?? "");
    const refreshToken = String(token.refresh_token ?? "");
    const expiresIn = Number(token.expires_in ?? 0);
    const scopes = String(token.scope ?? "").split(/\s+/).filter(Boolean);
    if (accessToken.length < 20 || refreshToken.length < 20 || !Number.isFinite(expiresIn) || expiresIn < 60
      || !requiredScopes.every((scope) => scopes.includes(scope))) {
      throw new Error("Xero did not grant the required accounting scopes");
    }

    const connections = await getConnections(accessToken);
    if (connections.length !== 1) throw new Error("Select exactly one Xero organisation and reconnect");
    const connection = connections[0] ?? {};
    const tenantId = uuid(connection.tenantId);
    const tenantName = String(connection.tenantName ?? "").trim();
    const tenantType = String(connection.tenantType ?? "ORGANISATION").trim();
    if (!tenantId || tenantName.length < 2) throw new Error("Xero organisation details are invalid");

    await rpc(supabaseUrl, serviceKey, serviceKey, "service_store_xero_connection", {
      p_business_id: claimed.businessId,
      p_connected_by_user_id: claimed.userId,
      p_xero_tenant_id: tenantId,
      p_tenant_name: tenantName,
      p_tenant_type: tenantType,
      p_granted_scopes: scopes,
      p_encrypted_access_token: encryptXeroToken(accessToken, encryptionKey),
      p_encrypted_refresh_token: encryptXeroToken(refreshToken, encryptionKey),
      p_access_token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
    });
    return finish("connected");
  } catch (cause) {
    console.error("QuickQuote Xero callback failed", cause instanceof Error ? cause.message.slice(0, 240) : "unknown error");
    return finish("error");
  }
}

async function handleSync(request: Request, body: Record<string, unknown>): Promise<Response> {
  const businessId = uuid(body.businessId);
  const quoteVersionId = uuid(body.quoteVersionId);
  const idempotencyKey = uuid(body.idempotencyKey);
  if (!businessId || !quoteVersionId || !idempotencyKey) return json(400, { error: "Xero sync request is invalid" });

  const supabaseUrl = env("VITE_SUPABASE_URL").replace(/\/$/, "");
  const publishableKey = env("VITE_SUPABASE_PUBLISHABLE_KEY");
  const serviceKey = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY");
  const clientId = env("XERO_CLIENT_ID");
  const clientSecret = env("XERO_CLIENT_SECRET");
  const encryptionKey = env("XERO_TOKEN_ENCRYPTION_KEY");
  if (!supabaseUrl || !publishableKey || !serviceKey || !clientId || !clientSecret || !encryptionKey) return json(503, { error: "Xero is not configured yet" });

  const userToken = userAccessToken(request);
  const prepared = await rpc(supabaseUrl, publishableKey, userToken, "api_prepare_xero_sync", {
    p_business_id: businessId,
    p_quote_version_id: quoteVersionId,
    p_job_id: randomUUID(),
    p_idempotency_key: idempotencyKey,
  }) as { jobId: string; status: string; attemptCount: number; errorCode?: string | null; retryAfter?: string | null };

  if (prepared.status === "succeeded") return json(200, { result: prepared, alreadySynced: true });

  let claim: XeroSyncClaim | null = null;
  try {
    claim = await rpc(supabaseUrl, serviceKey, serviceKey, "service_claim_xero_sync", {
      p_business_id: businessId,
      p_job_id: prepared.jobId,
    }) as XeroSyncClaim;

    let accessToken = decryptXeroToken(claim.encryptedAccessToken, encryptionKey);
    const refreshToken = decryptXeroToken(claim.encryptedRefreshToken, encryptionKey);
    const expiresAt = new Date(claim.accessTokenExpiresAt).valueOf();
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() + 60_000) {
      const refreshed = await refreshTokens(clientId, clientSecret, refreshToken);
      const nextAccess = String(refreshed.access_token ?? "");
      const nextRefresh = String(refreshed.refresh_token ?? "");
      const expiresIn = Number(refreshed.expires_in ?? 0);
      if (nextAccess.length < 20 || nextRefresh.length < 20 || !Number.isFinite(expiresIn) || expiresIn < 60) throw new UpstreamError(401, "XERO_TOKEN_REFRESH", "Xero returned invalid refreshed credentials");
      await rpc(supabaseUrl, serviceKey, serviceKey, "service_update_xero_tokens", {
        p_business_id: businessId,
        p_job_id: prepared.jobId,
        p_expected_token_version: claim.tokenVersion,
        p_encrypted_access_token: encryptXeroToken(nextAccess, encryptionKey),
        p_encrypted_refresh_token: encryptXeroToken(nextRefresh, encryptionKey),
        p_access_token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      });
      accessToken = nextAccess;
    }

    const transport = {
      async findContact(contactNumber: string): Promise<XeroContactRecord | null> {
        try {
          return firstContact(await xeroApi(accessToken, claim!.tenantId, `Contacts/${encodeURIComponent(contactNumber)}`));
        } catch (cause) {
          if (cause instanceof UpstreamError && cause.status === 404) return null;
          throw cause;
        }
      },
      async createContact(payload: Record<string, unknown>, key: string): Promise<XeroContactRecord> {
        const created = firstContact(await xeroApi(accessToken, claim!.tenantId, "Contacts", {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ Contacts: [payload] }),
        }));
        if (!created) throw new UpstreamError(502, "XERO_CONTACT_RESPONSE", "Xero did not return the created contact");
        return created;
      },
      async findInvoice(invoiceNumber: string): Promise<XeroInvoiceRecord | null> {
        try {
          return firstInvoice(await xeroApi(accessToken, claim!.tenantId, `Invoices/${encodeURIComponent(invoiceNumber)}`));
        } catch (cause) {
          if (cause instanceof UpstreamError && cause.status === 404) return null;
          throw cause;
        }
      },
      async createInvoice(payload: Record<string, unknown>, key: string): Promise<XeroInvoiceRecord> {
        const created = firstInvoice(await xeroApi(accessToken, claim!.tenantId, "Invoices", {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ Invoices: [payload] }),
        }));
        if (!created) throw new UpstreamError(502, "XERO_INVOICE_RESPONSE", "Xero did not return the created draft invoice");
        return created;
      },
    };

    const synced = await syncAcceptedQuoteWithXero(claim, transport);
    const completed = await rpc(supabaseUrl, serviceKey, serviceKey, "service_complete_xero_sync", {
      p_business_id: businessId,
      p_job_id: prepared.jobId,
      p_xero_contact_id: synced.contactId,
      p_xero_invoice_id: synced.invoiceId,
      p_xero_invoice_number: synced.invoiceNumber,
    });
    return json(200, { result: completed, recovered: { contact: synced.recoveredExistingContact, invoice: synced.recoveredExistingInvoice } });
  } catch (cause) {
    if (claim) {
      const failure = failureCode(cause);
      try {
        await rpc(supabaseUrl, serviceKey, serviceKey, "service_fail_xero_sync", {
          p_business_id: businessId,
          p_job_id: prepared.jobId,
          p_error_code: failure.code,
          p_retry_after: failure.retryAfter,
          p_reconnect_required: failure.reconnect,
        });
      } catch { /* preserve the original error */ }
    }
    console.error("QuickQuote Xero sync failed", cause instanceof Error ? cause.message.slice(0, 240) : "unknown error");
    if (cause instanceof UpstreamError && cause.status === 429) return json(429, { error: "Xero rate limit reached. Retry shortly." });
    if (cause instanceof UpstreamError && cause.status === 401) return json(409, { error: "Reconnect Xero and retry." });
    return json(502, { error: cause instanceof Error && /totals|reconcile/i.test(cause.message) ? "Xero totals did not match the accepted QuickQuote version. Sync was stopped." : "Xero sync failed without changing the accepted quote. Retry is safe." });
  }
}

export default async (request: Request): Promise<Response> => {
  if (request.method === "GET") return handleCallback(request);
  if (request.method !== "POST") return json(405, { error: "Method not allowed" });
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 16_384) return json(413, { error: "Request is too large" });

  try {
    const body = await request.json() as Record<string, unknown>;
    const action = String(body.action ?? "").trim().toLowerCase();
    if (action === "start") return await handleStart(request, body);
    if (action === "sync") return await handleSync(request, body);
    return json(400, { error: "Xero action is invalid" });
  } catch (cause) {
    if (cause instanceof SyntaxError) return json(400, { error: "Request body must be valid JSON" });
    if (cause instanceof RpcError) {
      if (cause.status === 401 || cause.code === "42501") return json(401, { error: "Sign in again and retry" });
      if (cause.code === "55000") return json(409, { error: cause.message });
      if (cause.code === "22023") return json(400, { error: cause.message });
    }
    console.error("QuickQuote Xero request failed", cause instanceof Error ? cause.message.slice(0, 240) : "unknown error");
    return json(502, { error: "Xero request failed. No QuickQuote financial values were changed." });
  }
};

export const config: Config = {
  path: "/api/xero",
};
