import { calculateQuote } from "../../lib/pricing.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...jsonHeaders, allow: "POST" },
    });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 250_000) {
    return new Response(JSON.stringify({ error: "Pricing request is too large" }), {
      status: 413,
      headers: jsonHeaders,
    });
  }

  try {
    const payload = await request.json() as { input?: unknown };
    if (!payload || typeof payload !== "object" || !payload.input) {
      return new Response(JSON.stringify({ error: "Pricing input is required" }), {
        status: 400,
        headers: jsonHeaders,
      });
    }

    const result = calculateQuote(payload.input as Parameters<typeof calculateQuote>[0]);
    return new Response(JSON.stringify(result), { status: 200, headers: jsonHeaders });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Pricing calculation failed";
    return new Response(JSON.stringify({ error: message.slice(0, 300) }), {
      status: 400,
      headers: jsonHeaders,
    });
  }
}
