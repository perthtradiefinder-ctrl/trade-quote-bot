import { Buffer } from "node:buffer";
import type { Config, Context } from "@netlify/functions";

declare const Netlify: {
  env: { get(name: string): string | undefined };
};

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

type MakeoverPayload = {
  imageDataUrl?: string;
  maskDataUrl?: string;
  projectType?: string;
  paver?: { name?: string; colour?: string; size?: string };
  pattern?: string;
};

function respond(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...jsonHeaders, ...headers },
  });
}

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
}

function safe(value: unknown, fallback: string, max = 80): string {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max) || fallback;
}

function dataUrlToBlob(value: string, options: { mask?: boolean } = {}): Blob {
  const match = /^data:(image\/(jpeg|png|webp));base64,(.+)$/s.exec(value);
  if (!match) throw new Error("Invalid image payload");
  if (options.mask && match[1] !== "image/png") throw new Error("Mask must be a PNG image");

  const bytes = Buffer.from(match[3], "base64");
  if (bytes.length === 0) throw new Error("Image payload is empty");
  if (bytes.length > 3_000_000) throw new Error("Image is too large; use a smaller photo");

  return new Blob([new Uint8Array(bytes)], { type: match[1] });
}

export default async function generateMakeover(req: Request, _context: Context): Promise<Response> {
  if (req.method !== "POST") return respond(405, { error: "Method not allowed" }, { allow: "POST" });

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 5_500_000) {
    return respond(413, { error: "Makeover request is too large" });
  }

  try {
    const raw = await req.text();
    if (raw.length > 5_500_000) return respond(413, { error: "Makeover request is too large" });

    const body = (raw.trim() ? JSON.parse(raw) : {}) as MakeoverPayload;
    if (!body.imageDataUrl || !body.maskDataUrl) {
      return respond(400, { error: "Photo and paving-area mask are required" });
    }

    const apiKey = env("OPENAI_API_KEY");
    if (!apiKey) {
      return respond(503, {
        error: "Photorealistic generation is not connected yet; the local concept preview remains available.",
        code: "MAKEOVER_IMAGE_KEY_MISSING",
      });
    }

    const source = dataUrlToBlob(body.imageDataUrl);
    const mask = dataUrlToBlob(body.maskDataUrl, { mask: true });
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
      "Do not redesign the property, move objects, add landscaping, add furniture, change architecture, or alter unmasked areas unnecessarily.",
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
      console.error(
        "Makeover image edit failed",
        response.status,
        (result.error?.message ?? "OpenAI image edit failed").slice(0, 240),
      );
      return respond(502, { error: "Photorealistic generation failed. The concept preview is still available." });
    }

    const first = result.data?.[0];
    if (first?.b64_json) return respond(200, { imageDataUrl: `data:image/png;base64,${first.b64_json}` });
    if (first?.url) return respond(200, { imageDataUrl: first.url });
    return respond(502, { error: "Image service returned no image" });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Makeover generation failed";
    return respond(400, { error: message.slice(0, 300) });
  }
}

export const config: Config = {
  path: "/api/generate-makeover",
};
