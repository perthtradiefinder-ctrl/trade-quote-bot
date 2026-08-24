import type { Context, Config } from "@netlify/functions";
import { AuthBoundaryError, requireVerifiedBusinessContext } from "../../lib/server-auth.ts";
import { createServerUserSupabaseClient } from "../../lib/supabase-clients.ts";

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export default async function handler(request: Request, _context: Context): Promise<Response> {
  const url = Netlify.env.get("SUPABASE_URL") ?? "";
  const publishableKey = Netlify.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  const requestedBusinessId = new URL(request.url).searchParams.get("businessId");

  try {
    const authContext = await requireVerifiedBusinessContext({
      authorizationHeader: request.headers.get("authorization"),
      requestedBusinessId,
      createClient: (accessToken) =>
        createServerUserSupabaseClient({ url, publishableKey }, accessToken),
    });

    return json(200, {
      user: { id: authContext.user.id, email: authContext.user.email ?? null },
      memberships: authContext.memberships,
      activeMembership: authContext.activeMembership,
      requiresBusinessSelection: authContext.requiresBusinessSelection,
    });
  } catch (error) {
    if (error instanceof AuthBoundaryError) return json(error.status, { error: error.code });
    console.error("auth_context_failed", { error });
    return json(500, { error: "AUTH_CONTEXT_UNAVAILABLE" });
  }
}

export const config: Config = {
  path: "/api/auth/context",
  method: "GET",
};
