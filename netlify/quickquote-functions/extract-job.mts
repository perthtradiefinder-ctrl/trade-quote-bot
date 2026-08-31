import { extractAreaMeasurements, formatAreaMeasurements } from "../../lib/intake-measurements.ts";
import { classifyPavingService } from "../../lib/intake-service.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

type IntakeRequest = {
  businessId?: string;
  text?: string;
  images?: string[];
};

type OpenAIContent = { type?: string; text?: string };
type OpenAIOutput = { content?: OpenAIContent[] };

function cleanUrl(value: string | undefined): string {
  return (value ?? "").trim().replace(/\/$/, "");
}

function getOutputText(payload: { output?: OpenAIOutput[] }): string | null {
  for (const item of payload.output ?? []) {
    for (const content of item.content ?? []) {
      if (content.type === "output_text" && typeof content.text === "string") return content.text;
    }
  }
  return null;
}

async function verifyUser(accessToken: string, businessId: string): Promise<boolean> {
  const supabaseUrl = cleanUrl(Netlify.env.get("VITE_SUPABASE_URL"));
  const publishableKey = (Netlify.env.get("VITE_SUPABASE_PUBLISHABLE_KEY") ?? "").trim();
  if (!supabaseUrl || !publishableKey) throw new Error("Supabase server configuration is unavailable");

  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, authorization: `Bearer ${accessToken}` },
  });
  if (!userResponse.ok) return false;
  const user = await userResponse.json() as { id?: string };
  if (!user.id) return false;

  const membershipUrl = new URL(`${supabaseUrl}/rest/v1/business_members`);
  membershipUrl.searchParams.set("select", "business_id");
  membershipUrl.searchParams.set("business_id", `eq.${businessId}`);
  membershipUrl.searchParams.set("user_id", `eq.${user.id}`);
  membershipUrl.searchParams.set("status", "eq.active");
  membershipUrl.searchParams.set("limit", "1");
  const membershipResponse = await fetch(membershipUrl, {
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
    },
  });
  if (!membershipResponse.ok) return false;
  const memberships = await membershipResponse.json() as unknown[];
  return memberships.length === 1;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...jsonHeaders, allow: "POST" },
    });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) return new Response(JSON.stringify({ error: "Authentication required" }), { status: 401, headers: jsonHeaders });

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 4_500_000) {
    return new Response(JSON.stringify({ error: "Job intake is too large" }), { status: 413, headers: jsonHeaders });
  }

  try {
    const body = await request.json() as IntakeRequest;
    const businessId = body.businessId?.trim() ?? "";
    const text = body.text?.trim() ?? "";
    const images = Array.isArray(body.images) ? body.images.slice(0, 3) : [];
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) throw new Error("Business is required");
    if (text.length > 12000) throw new Error("Job description is too long");
    if (!text && images.length === 0) throw new Error("Describe the job or add a photo");
    if (images.some((image) => typeof image !== "string" || image.length > 1_400_000 || !/^data:image\/(jpeg|png|webp);base64,/i.test(image))) {
      throw new Error("One or more photos are not supported");
    }
    if (!(await verifyUser(accessToken, businessId))) {
      return new Response(JSON.stringify({ error: "Business access denied" }), { status: 403, headers: jsonHeaders });
    }

    const apiKey = (Netlify.env.get("OPENAI_API_KEY") ?? "").trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "AI intake is not configured yet" }), { status: 503, headers: jsonHeaders });
    }

    const content: Array<Record<string, unknown>> = [{
      type: "input_text",
      text: `Estimator description:\n${text || "No text supplied. Use photos only for qualitative observations."}`,
    }];
    for (const image of images) content.push({ type: "input_image", image_url: image, detail: "low" });

    const schema = {
      type: "object",
      additionalProperties: false,
      required: ["serviceType", "areaM2", "excavationDepthMm", "baseDepthMm", "beddingDepthMm", "edgingM", "accessNotes", "materialNotes", "demolitionNotes", "otherNotes", "requiresConfirmation"],
      properties: {
        serviceType: { type: ["string", "null"] },
        areaM2: { type: ["number", "null"], minimum: 0 },
        excavationDepthMm: { type: ["number", "null"], minimum: 0 },
        baseDepthMm: { type: ["number", "null"], minimum: 0 },
        beddingDepthMm: { type: ["number", "null"], minimum: 0 },
        edgingM: { type: ["number", "null"], minimum: 0 },
        accessNotes: { type: ["string", "null"] },
        materialNotes: { type: ["string", "null"] },
        demolitionNotes: { type: ["string", "null"] },
        otherNotes: { type: "array", items: { type: "string" }, maxItems: 12 },
        requiresConfirmation: { type: "array", items: { type: "string" }, maxItems: 12 },
      },
    };

    const openAIResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-5.6-luna",
        reasoning: { effort: "none" },
        instructions: "You extract structured facts for an Australian paving estimator. Never calculate or suggest a price. Never infer numeric area, depth, length or quantity from a photo. Numeric measurements may only come from the estimator's text. Do not calculate area from length-by-width dimensions; the server performs that arithmetic deterministically. Explicit estimator text is authoritative over photo observations. If the estimator explicitly states access conditions or demolition scope, do not mark those fields for confirmation merely because a photo looks narrower or shows only part of the work. Photos may add non-conflicting qualitative observations about visible surface, access, demolition or material, but photo-derived facts remain unconfirmed. Keep notes short. Put every genuinely uncertain or photo-derived field name in requiresConfirmation.",
        input: [{ role: "user", content }],
        text: { format: { type: "json_schema", name: "quickquote_job_intake", strict: true, schema } },
        max_output_tokens: 900,
      }),
    });

    const responseBody = await openAIResponse.json() as { output?: OpenAIOutput[]; error?: { message?: string } };
    if (!openAIResponse.ok) {
      const detail = responseBody.error?.message ?? "OpenAI request failed";
      console.error("QuickQuote AI intake failed", openAIResponse.status, detail.slice(0, 240));
      return new Response(JSON.stringify({ error: "AI extraction failed. Try again or use manual entry." }), { status: 502, headers: jsonHeaders });
    }

    const outputText = getOutputText(responseBody);
    if (!outputText) throw new Error("AI extraction returned no structured result");
    const result = JSON.parse(outputText) as Record<string, unknown>;

    // Explicit removal instructions are deterministic business logic, not an AI guess.
    // They must select the remove-and-replace template so demolition work is not omitted.
    result.serviceType = classifyPavingService(
      typeof result.serviceType === "string" ? result.serviceType : null,
      text,
    );

    // Measurements supplied in estimator text are safe to calculate deterministically.
    // This is deliberately separate from the AI/photo path so photos can never create
    // a numeric area. Keep the individual rectangles visible for final confirmation.
    const calculated = extractAreaMeasurements(text);
    if (calculated.totalAreaM2 !== null) {
      result.areaM2 = calculated.totalAreaM2;
      result.measurements = calculated.measurements;

      const measurementNote = `Measurements: ${formatAreaMeasurements(calculated.measurements)}; Total: ${calculated.totalAreaM2.toFixed(2)} m²`;
      const otherNotes = Array.isArray(result.otherNotes) ? result.otherNotes.filter((item): item is string => typeof item === "string") : [];
      result.otherNotes = [measurementNote, ...otherNotes.filter((item) => !/^Measurements:/i.test(item))].slice(0, 12);

      const confirmations = Array.isArray(result.requiresConfirmation)
        ? result.requiresConfirmation.filter((item): item is string => typeof item === "string")
        : [];
      result.requiresConfirmation = confirmations.filter((item) => !/^areaM2\b/i.test(item.trim()));
    }

    return new Response(JSON.stringify({ result }), { status: 200, headers: jsonHeaders });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "AI intake failed";
    return new Response(JSON.stringify({ error: message.slice(0, 300) }), { status: 400, headers: jsonHeaders });
  }
}

export const config = { path: "/api/extract-job" };