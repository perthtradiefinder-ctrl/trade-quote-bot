import { createHash, createHmac } from "node:crypto";
import type { Config, Context } from "@netlify/functions";

import { isValidCustomerResponseToken } from "../../lib/customer-response.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};

type ResponseRequest = {
  action?: string;
  token?: string;
  idempotencyKey?: string;
  responseType?: string;
  responderName?: string;
  responderEmail?: string;
  question?: string | null;
};

class SupabaseRpcError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...extraHeaders } });
}

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function requestIpHash(serviceKey: string, context: Context, request: Request): string {
  const ip = context.ip || request.headers.get("x-nf-client-connection-ip") || "unavailable";
  return createHmac("sha256", serviceKey).update(`quickquote-customer-response-ip:${ip}`, "utf8").digest("hex");
}

async function rpc(
  supabaseUrl: string,
  serviceKey: string,
  functionName: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) as { code?: string; message?: string } : null;
  if (!response.ok) {
    throw new SupabaseRpcError(response.status, payload?.code ?? "", payload?.message ?? "Customer response failed");
  }
  return payload;
}

async function checkRateLimit(
  supabaseUrl: string,
  serviceKey: string,
  subjectHash: string,
  action: string,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const result = await rpc(supabaseUrl, serviceKey, "service_check_api_rate_limit", {
    p_scope: action === "view" ? "customer_quote_view" : "customer_quote_response",
    p_subject_hash: subjectHash,
    p_request_limit: action === "view" ? 60 : 20,
    p_window_seconds: 600,
  }) as { allowed?: boolean; retryAfterSeconds?: number };
  return {
    allowed: result.allowed === true,
    retryAfterSeconds: Number.isInteger(result.retryAfterSeconds) ? Number(result.retryAfterSeconds) : 600,
  };
}

export default async (request: Request, context: Context): Promise<Response> => {
  if (request.method !== "POST") return json(405, { error: "Method not allowed" }, { allow: "POST" });
  // Staging preview remains closed until a staging-only server credential is
  // deliberately provisioned and the end-to-end response gate is opened.
  // Production handling is not affected.
  if (context.deploy?.context === "deploy-preview"
    && env("TQG_STAGING_SERVER_DISABLED") !== "false") {
    return json(503, { error: "Staging customer-response service is not enabled" });
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 16_384) return json(413, { error: "Request is too large" });

  try {
    const body = await request.json() as ResponseRequest;
    const action = String(body.action ?? "").trim().toLowerCase();
    const token = String(body.token ?? "").trim();
    if (!["view", "respond"].includes(action) || !isValidCustomerResponseToken(token)) {
      return json(400, { error: "Customer quote link is unavailable or expired" });
    }

    const supabaseUrl = env("VITE_SUPABASE_URL").replace(/\/$/, "");
    const serviceKey = env("SUPABASE_SECRET_KEY");
    if (!supabaseUrl || !serviceKey) return json(503, { error: "Customer response service is not configured" });

    const ipHash = requestIpHash(serviceKey, context, request);
    const limit = await checkRateLimit(supabaseUrl, serviceKey, ipHash, action);
    if (!limit.allowed) {
      return json(429, { error: "Too many requests. Please try again shortly." }, {
        "retry-after": String(limit.retryAfterSeconds),
      });
    }

    const hash = tokenHash(token);
    const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 500);
    if (action === "view") {
      const result = await rpc(supabaseUrl, serviceKey, "service_get_customer_quote_response_by_token", {
        p_token_hash: hash,
        p_request_ip_hash: ipHash,
        p_user_agent: userAgent,
      });
      return json(200, { result });
    }

    const idempotencyKey = String(body.idempotencyKey ?? "").trim();
    const responseType = String(body.responseType ?? "").trim().toLowerCase();
    const responderName = String(body.responderName ?? "").trim();
    const responderEmail = String(body.responderEmail ?? "").trim().toLowerCase();
    const question = typeof body.question === "string" ? body.question.trim() : null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)
      || !["accept", "decline", "question"].includes(responseType)
      || responderName.length < 2 || responderName.length > 160
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(responderEmail)
      || (responseType === "question" && (!question || question.length < 2 || question.length > 2000))
      || (responseType !== "question" && question)) {
      return json(400, { error: "Check the response details and try again" });
    }

    const result = await rpc(supabaseUrl, serviceKey, "service_respond_to_customer_quote_by_token", {
      p_token_hash: hash,
      p_idempotency_key: idempotencyKey,
      p_response_type: responseType,
      p_responder_name: responderName,
      p_responder_email: responderEmail,
      p_question_text: question,
      p_request_ip_hash: ipHash,
      p_user_agent: userAgent,
    });
    return json(200, { result });
  } catch (cause) {
    if (cause instanceof SyntaxError) return json(400, { error: "Request body must be valid JSON" });
    if (cause instanceof SupabaseRpcError) {
      if (cause.code === "22023") return json(409, { error: "This response request conflicts with an earlier submission" });
      if (cause.code === "42501" || cause.code === "55000") {
        return json(404, { error: "Customer quote link is unavailable or expired" });
      }
    }
    console.error("QuickQuote customer response failed", cause instanceof Error ? cause.message.slice(0, 240) : "unknown error");
    return json(502, { error: "Customer response could not be recorded. Please try again." });
  }
};

export const config: Config = {
  path: "/api/customer-response",
};
