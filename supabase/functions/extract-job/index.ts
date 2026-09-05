import { extractJobIntakeServer, JobIntakeServerError } from "../../../lib/extract-job-core.ts";
import { corsHeaders, handleCorsPreflight } from "../_shared/cors.ts";

const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
type IntakeRequest = { businessId?: string; text?: string; images?: string[] };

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

    const accessToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!accessToken) return jsonResponse(request, 401, { error: "Authentication required" });

    const contentLength = Number(request.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > 4_500_000) {
      return jsonResponse(request, 413, { error: "Job intake is too large" });
    }

    try {
      const body = await request.json() as IntakeRequest;
      const result = await extractJobIntakeServer({
        accessToken,
        businessId: body.businessId?.trim() ?? "",
        text: body.text?.trim() ?? "",
        images: Array.isArray(body.images) ? body.images.slice(0, 3) : [],
      }, {
        supabaseUrl: Deno.env.get("SUPABASE_URL") ?? "",
        supabasePublishableKey: Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("VITE_SUPABASE_PUBLISHABLE_KEY") ?? "",
        openAiApiKey: Deno.env.get("OPENAI_API_KEY") ?? "",
      });

      return jsonResponse(request, 200, { result });
    } catch (cause) {
      if (cause instanceof JobIntakeServerError) {
        return jsonResponse(request, cause.statusCode, { error: cause.message.slice(0, 300) });
      }
      return jsonResponse(request, 400, { error: (cause instanceof Error ? cause.message : "AI intake failed").slice(0, 300) });
    }
  },
};
