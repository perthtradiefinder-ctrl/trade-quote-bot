import { Buffer } from "node:buffer";
import type { Config, Context } from "@netlify/functions";

declare const Netlify: { env: { get(name: string): string | undefined } };

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

type MakeoverPayload = {
  imageDataUrl?: string;
  maskDataUrl?: string;
  paver?: { name?: string; mainColour?: string; borderColour?: string; size?: string };
  pattern?: string;
  border?: { enabled?: boolean; courses?: number; position?: string };
};

function respond(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function env(name: string): string { return (Netlify.env.get(name) ?? "").trim(); }
function safe(value: unknown, fallback: string, max = 100): string {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max) || fallback;
}

async function requireSignedInUser(req: Request): Promise<void> {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  const token = match?.[1]?.trim() ?? "";
  const supabaseUrl = env("VITE_SUPABASE_URL").replace(/\/$/, "");
  const publishableKey = env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !publishableKey) throw new Error("MakQuote authentication is not configured");
  if (token.length < 20) throw new Error("Sign in again and retry");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("Sign in again and retry");
}

function dataUrlToBlob(value: string, options: { mask?: boolean } = {}): Blob {
  const match = /^data:(image\/(jpeg|png|webp));base64,(.+)$/s.exec(value);
  if (!match) throw new Error("Invalid image payload");
  if (options.mask && match[1] !== "image/png") throw new Error("Mask must be PNG");
  const bytes = Buffer.from(match[3], "base64");
  if (!bytes.length) throw new Error("Image payload is empty");
  if (bytes.length > 3_000_000) throw new Error("Image is too large; use a smaller photo");
  return new Blob([new Uint8Array(bytes)], { type: match[1] });
}

export default async function generateMakeover(req: Request, _context: Context): Promise<Response> {
  if (req.method !== "POST") return respond(405, { error: "Method not allowed" });
  try {
    await requireSignedInUser(req);
    const raw = await req.text();
    if (raw.length > 5_500_000) return respond(413, { error: "Makeover request is too large" });
    const body = (raw.trim() ? JSON.parse(raw) : {}) as MakeoverPayload;
    if (!body.imageDataUrl || !body.maskDataUrl) return respond(400, { error: "Photo and marked paving area are required" });

    const apiKey = env("OPENAI_API_KEY");
    if (!apiKey) return respond(503, { error: "Paver Makeover image generation is not configured yet", code: "MAKEOVER_IMAGE_KEY_MISSING" });

    const source = dataUrlToBlob(body.imageDataUrl);
    const mask = dataUrlToBlob(body.maskDataUrl, { mask: true });
    const product = safe(body.paver?.name, "selected paving product");
    const size = safe(body.paver?.size, "confirmed paver size");
    const mainColour = safe(body.paver?.mainColour, "confirmed main colour");
    const pattern = safe(body.pattern, "confirmed laying pattern");
    const borderEnabled = body.border?.enabled === true;
    const borderColour = safe(body.paver?.borderColour, mainColour);
    const borderCourses = Number.isInteger(body.border?.courses) && Number(body.border?.courses) > 0 ? Number(body.border?.courses) : 1;
    const borderPosition = safe(body.border?.position, "outer edge");
    const squarePaver = /^\s*190\s*[x×]\s*190\b/i.test(size);
    const shapeInstruction = squarePaver
      ? "The selected unit is a SQUARE paver: each visible paver face must read as approximately 1:1 width-to-length in perspective. Do not turn it into a long rectangular brick or stretcher paver."
      : `Match the confirmed paver face proportions implied by ${size}; do not substitute a different brick/paver shape.`;
    const borderInstruction = borderEnabled
      ? `Include exactly ${borderCourses} course(s) of ${borderColour} feature pavers at ${borderPosition}. The feature course must use the same confirmed ${size} unit size unless the user specification explicitly says otherwise. Keep ${mainColour} as the main paving field.`
      : `NO contrasting border or feature course is selected. The entire masked paving area must use ${mainColour}; do not add cream, limestone, white, light-grey or any other contrasting edge strip.`;

    const prompt = [
      "Photorealistically renovate only the transparent masked paving region in this site photo.",
      `The confirmed product is ${product}, size ${size}, main colour ${mainColour}, laid in ${pattern}.`,
      shapeInstruction,
      borderInstruction,
      "Treat the confirmed product size, paver shape, main colour and border on/off state as hard visual constraints, not suggestions.",
      "Keep joint spacing narrow and realistic, maintain consistent paver module size across foreground and distance, and scale the paving using scene perspective rather than changing the product dimensions.",
      "Respect the original camera angle, perspective, paving boundaries, falls and visible geometry.",
      "Preserve the house, walls, doors, fences, garden beds, drains, kerbs, plants and every unmasked object as photographed.",
      "Do not measure the job, infer quantities, add landscaping, move objects or alter architecture.",
      "This is an indicative visual customer preview only. Commercial measurements and pricing come from deterministic MakQuote data.",
    ].join(" ");

    const form = new FormData();
    form.append("model", "gpt-image-2");
    form.append("prompt", prompt);
    form.append("image", source, "source.jpg");
    form.append("mask", mask, "mask.png");
    form.append("size", "1024x1024");

    const response = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { authorization: `Bearer ${apiKey}` }, body: form });
    const result = await response.json() as { data?: Array<{ b64_json?: string; url?: string }>; error?: { message?: string } };
    if (!response.ok) {
      console.error("MakQuote makeover image edit failed", response.status, (result.error?.message ?? "image edit failed").slice(0, 200));
      return respond(502, { error: "Paver Makeover generation failed. Try again or keep the original photo." });
    }
    const first = result.data?.[0];
    if (first?.b64_json) return respond(200, { imageDataUrl: `data:image/png;base64,${first.b64_json}` });
    if (first?.url) {
      const imageResponse = await fetch(first.url);
      if (!imageResponse.ok) return respond(502, { error: "Generated image could not be prepared" });
      const bytes = Buffer.from(await imageResponse.arrayBuffer());
      return respond(200, { imageDataUrl: `data:image/png;base64,${bytes.toString("base64")}` });
    }
    return respond(502, { error: "Image service returned no image" });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Makeover generation failed";
    const status = /sign in/i.test(message) ? 401 : 400;
    return respond(status, { error: message.slice(0, 300) });
  }
}

export const config: Config = { path: "/api/generate-makeover" };
