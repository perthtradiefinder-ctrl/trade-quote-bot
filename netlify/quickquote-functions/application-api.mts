import type { Context, Config } from "@netlify/functions";
import {
  ApplicationApiError,
  callApplicationRpc,
  parseApplicationBody,
  parseApplicationResource,
  parseIdempotencyKey,
  safeApplicationDiagnostic,
} from "../../lib/application-api.ts";
import { AuthBoundaryError, requireVerifiedBusinessContext } from "../../lib/server-auth.ts";
import { createServerUserSupabaseClient } from "../../lib/supabase-clients.ts";

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export default async function handler(request: Request, _context: Context): Promise<Response> {
  const requestId = crypto.randomUUID();

  try {
    const body = parseApplicationBody(await request.text());
    const businessId = String(body.businessId);
    const resource = parseApplicationResource(new URL(request.url).pathname);
    const idempotencyKey = parseIdempotencyKey(request.headers.get("idempotency-key"));
    const authContext = await requireVerifiedBusinessContext({
      authorizationHeader: request.headers.get("authorization"),
      requestedBusinessId: businessId,
      createClient: (accessToken) => createServerUserSupabaseClient({
        url: Netlify.env.get("SUPABASE_URL") ?? "",
        publishableKey: Netlify.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "",
      }, accessToken),
    });

    const result = await callApplicationRpc({
      client: authContext.client,
      resource,
      businessId,
      idempotencyKey,
      body,
    });
    return json(200, { ok: true, result, requestId });
  } catch (error) {
    if (error instanceof AuthBoundaryError) {
      return json(error.status, { ok: false, error: error.code, requestId });
    }
    if (error instanceof ApplicationApiError) {
      console.error("application_api_rejected", {
        requestId,
        ...safeApplicationDiagnostic(error),
      });
      return json(error.status, { ok: false, error: error.code, requestId });
    }
    console.error("application_api_failed", { requestId, error });
    return json(500, { ok: false, error: "API_UNAVAILABLE", requestId });
  }
}

export const config: Config = {
  path: "/api/application/:resource",
  method: "POST",
};
