import { calculateQuote } from "../../../lib/pricing.ts";
import { corsHeaders, handleCorsPreflight } from "../_shared/cors.ts";

const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function jsonResponse(request: Request, status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...jsonHeaders, ...corsHeaders(request), ...headers },
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const preflight = handleCorsPreflight(request);
    if (preflight) return preflight;

    if (request.method !== "POST") {
      return jsonResponse(request, 405, { error: "Method not allowed" }, { allow: "POST" });
    }

    const contentLength = Number(request.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > 250_000) {
      return jsonResponse(request, 413, { error: "Pricing request is too large" });
    }

    try {
      const payload = await request.json() as { input?: unknown };
      if (!payload || typeof payload !== "object" || !payload.input) {
        return jsonResponse(request, 400, { error: "Pricing input is required" });
      }

      const result = calculateQuote(payload.input as Parameters<typeof calculateQuote>[0]);
      return jsonResponse(request, 200, result);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Pricing calculation failed";
      return jsonResponse(request, 400, { error: message.slice(0, 300) });
    }
  },
};
