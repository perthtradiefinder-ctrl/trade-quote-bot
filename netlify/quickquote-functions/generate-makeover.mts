import { Buffer } from "node:buffer";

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

type MakeoverPayload = {
  imageDataUrl?: string;
  maskDataUrl?: string;
  projectType?: string;
  paver?: { name?: string; colour?: string; size?: string };
  pattern?: string;
};

function jsonResponse(statusCode: number, body: unknown): LambdaResponse {
  return { statusCode, headers: jsonHeaders, body: JSON.stringify(body) };
}

function parseBody(event: LambdaEvent): MakeoverPayload {
  const raw = event.body ?? "";
  const text = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  return text ? JSON.parse(text) : {};
}

function dataUrlToBlob(value: string, expectedPrefix: "image/"): Blob {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(value);
  if (!match || !match[1].startsWith(expectedPrefix)) throw new Error("Invalid image payload");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > 4_000_000) throw new Error("Image is too large; use a smaller photo");
  return new Blob([bytes], { type: match[1] });
}

function safe(value: unknown, fallback: string, max = 80): string {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max) || fallback;
}

export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Method not allowed" });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return jsonResponse(503, {
      error: "Photorealistic generation is not connected yet; the local concept preview remains available.",
      code: "MAKEOVER_IMAGE_KEY_MISSING",
    });
  }

  try {
    const body = parseBody(event);
    if (!body.imageDataUrl || !body.maskDataUrl) return jsonResponse(400, { error: "Photo and paving-area mask are required" });

    const source = dataUrlToBlob(body.imageDataUrl, "image/");
    const mask = dataUrlToBlob(body.maskDataUrl, "image/");
    const projectType = safe(body.projectType, "outdoor area");
    const paverName = safe(body.paver?.name, "paver");
    const colour = safe(body.paver?.colour, "neutral");
    const size = safe(body.paver?.size, "standard size");
    const pattern = safe(body.pattern, "stretcher bond");

    const prompt = [
      `Photorealistically renovate only the transparent masked region of this ${projectType} photo.`,
      `Replace the masked ground surface with ${paverName} paving in ${colour}, approximately ${size}, laid in ${pattern}.`,
      "Respect the original camera angle, perspective, paving scale, edge boundaries, falls and visible geometry.",
      "Preserve the house, walls, doors, fences, garden beds, drains, kerbs, plants, vehicles, shadows and every unmasked object exactly as photographed.",
      "Do not redesign the property, move objects, add landscaping, add furniture, change architecture, or alter any unmasked pixels unnecessarily.",
      "The result is a realistic customer selection preview, not an artistic concept image.",
    ].join(" ");

    const form = new FormData();
    form.append("model", "gpt-image-2");
    form.append("prompt", prompt);
    form.append("image", source, "source.jpg");
    form.append("mask", mask, "mask.png");
    form.append("size", "1024x1024");

    const response = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}` },
      body: form,
    });

    const result = await response.json() as {
      data?: Array<{ b64_json?: string; url?: string }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      const message = result.error?.message ?? `Image generation failed (${response.status})`;
      return jsonResponse(response.status >= 500 ? 502 : 400, { error: message.slice(0, 300) });
    }

    const first = result.data?.[0];
    if (first?.b64_json) return jsonResponse(200, { imageDataUrl: `data:image/png;base64,${first.b64_json}` });
    if (first?.url) return jsonResponse(200, { imageDataUrl: first.url });
    return jsonResponse(502, { error: "Image service returned no image" });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Makeover generation failed";
    return jsonResponse(400, { error: message.slice(0, 300) });
  }
}
