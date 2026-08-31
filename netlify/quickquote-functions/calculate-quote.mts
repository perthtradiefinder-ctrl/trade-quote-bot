import { Buffer } from "node:buffer";

import { calculateQuote } from "../../lib/pricing.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

type LambdaEvent = {
  httpMethod?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
};

type LambdaResponse = {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
};

function jsonResponse(statusCode: number, body: unknown, headers: Record<string, string> = {}): LambdaResponse {
  return {
    statusCode,
    headers: { ...jsonHeaders, ...headers },
    body: JSON.stringify(body),
  };
}

function getHeader(event: LambdaEvent, name: string): string {
  const headers = event.headers ?? {};
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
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
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" }, { allow: "POST" });
  }

  const contentLength = Number(getHeader(event, "content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > 250_000) {
    return jsonResponse(413, { error: "Pricing request is too large" });
  }

  try {
    const payload = parseJsonBody(event) as { input?: unknown };
    if (!payload || typeof payload !== "object" || !payload.input) {
      return jsonResponse(400, { error: "Pricing input is required" });
    }

    const result = calculateQuote(payload.input as Parameters<typeof calculateQuote>[0]);
    return jsonResponse(200, result);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Pricing calculation failed";
    return jsonResponse(400, { error: message.slice(0, 300) });
  }
}
