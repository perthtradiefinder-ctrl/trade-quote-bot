import { Buffer } from "node:buffer";

import { extractJobIntakeServer, JobIntakeServerError } from "../../lib/extract-job-core.ts";

const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
type LambdaEvent = { httpMethod?: string; headers?: Record<string, string | undefined>; body?: string | null; isBase64Encoded?: boolean };
type LambdaResponse = { statusCode: number; headers: Record<string, string>; body: string };
type IntakeRequest = { businessId?: string; text?: string; images?: string[] };

function jsonResponse(statusCode: number, body: unknown, headers: Record<string, string> = {}): LambdaResponse {
  return { statusCode, headers: { ...jsonHeaders, ...headers }, body: JSON.stringify(body) };
}

function getHeader(event: LambdaEvent, name: string): string {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(event.headers ?? {})) {
    if (key.toLowerCase() === wanted) return value ?? "";
  }
  return "";
}

function parseJsonBody(event: LambdaEvent): unknown {
  const rawBody = event.body ?? "";
  const bodyText = event.isBase64Encoded ? Buffer.from(rawBody, "base64").toString("utf8") : rawBody;
  return bodyText.trim() ? JSON.parse(bodyText) : {};
}

export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Method not allowed" }, { allow: "POST" });

  const accessToken = getHeader(event, "authorization").replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) return jsonResponse(401, { error: "Authentication required" });

  const contentLength = Number(getHeader(event, "content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > 4_500_000) {
    return jsonResponse(413, { error: "Job intake is too large" });
  }

  try {
    const body = parseJsonBody(event) as IntakeRequest;
    const result = await extractJobIntakeServer({
      accessToken,
      businessId: body.businessId?.trim() ?? "",
      text: body.text?.trim() ?? "",
      images: Array.isArray(body.images) ? body.images.slice(0, 3) : [],
    }, {
      supabaseUrl: process.env.VITE_SUPABASE_URL ?? "",
      supabasePublishableKey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "",
      openAiApiKey: process.env.OPENAI_API_KEY ?? "",
    });

    return jsonResponse(200, { result });
  } catch (cause) {
    if (cause instanceof JobIntakeServerError) {
      return jsonResponse(cause.statusCode, { error: cause.message.slice(0, 300) });
    }
    return jsonResponse(400, { error: (cause instanceof Error ? cause.message : "AI intake failed").slice(0, 300) });
  }
}
