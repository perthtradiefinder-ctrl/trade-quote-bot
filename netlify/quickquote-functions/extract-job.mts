import { Buffer } from "node:buffer";

import { extractAreaMeasurements, formatAreaMeasurements } from "../../lib/intake-measurements.ts";
import { sanitizePhotoNumericNotes } from "../../lib/intake-photo-safety.ts";
import { applyPavingIntakeFacts } from "../../lib/intake-paving-facts.ts";
import { classifyPavingService } from "../../lib/intake-service.ts";
import { applyMaterialAliasNotes, resolveMaterialAliases, type MaterialAliasItem } from "../../lib/material-aliases.ts";

const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
type LambdaEvent = { httpMethod?: string; headers?: Record<string, string | undefined>; body?: string | null; isBase64Encoded?: boolean };
type LambdaResponse = { statusCode: number; headers: Record<string, string>; body: string };
type IntakeRequest = { businessId?: string; text?: string; images?: string[] };
type OpenAIContent = { type?: string; text?: string };
type OpenAIOutput = { content?: OpenAIContent[] };
function jsonResponse(statusCode: number, body: unknown, headers: Record<string, string> = {}): LambdaResponse { return { statusCode, headers: { ...jsonHeaders, ...headers }, body: JSON.stringify(body) }; }
function getHeader(event: LambdaEvent, name: string): string { const wanted = name.toLowerCase(); for (const [key, value] of Object.entries(event.headers ?? {})) if (key.toLowerCase() === wanted) return value ?? ""; return ""; }
function parseJsonBody(event: LambdaEvent): unknown { const rawBody = event.body ?? ""; const bodyText = event.isBase64Encoded ? Buffer.from(rawBody, "base64").toString("utf8") : rawBody; return bodyText.trim() ? JSON.parse(bodyText) : {}; }
function cleanUrl(value: string | undefined): string { return (value ?? "").trim().replace(/\/$/, ""); }
function getOutputText(payload: { output?: OpenAIOutput[] }): string | null { for (const item of payload.output ?? []) for (const content of item.content ?? []) if (content.type === "output_text" && typeof content.text === "string") return content.text; return null; }
function supabaseConfig(): { url: string; key: string } { const url = cleanUrl(process.env.VITE_SUPABASE_URL); const key = (process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim(); if (!url || !key) throw new Error("Supabase server configuration is unavailable"); return { url, key }; }
async function verifyUser(accessToken: string, businessId: string): Promise<boolean> {
  const { url: supabaseUrl, key: publishableKey } = supabaseConfig();
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: publishableKey, authorization: `Bearer ${accessToken}` } }); if (!userResponse.ok) return false;
  const user = await userResponse.json() as { id?: string }; if (!user.id) return false;
  const membershipUrl = new URL(`${supabaseUrl}/rest/v1/business_members`); membershipUrl.searchParams.set("select", "business_id"); membershipUrl.searchParams.set("business_id", `eq.${businessId}`); membershipUrl.searchParams.set("user_id", `eq.${user.id}`); membershipUrl.searchParams.set("status", "eq.active"); membershipUrl.searchParams.set("limit", "1");
  const membershipResponse = await fetch(membershipUrl, { headers: { apikey: publishableKey, authorization: `Bearer ${accessToken}`, accept: "application/json" } }); if (!membershipResponse.ok) return false;
  return ((await membershipResponse.json()) as unknown[]).length === 1;
}
async function fetchMaterialAliasItems(accessToken: string, businessId: string): Promise<MaterialAliasItem[]> {
  const { url: supabaseUrl, key: publishableKey } = supabaseConfig();
  const itemsUrl = new URL(`${supabaseUrl}/rest/v1/price_book_items`);
  itemsUrl.searchParams.set("select", "item_name,item_type,unit_code,match_aliases");
  itemsUrl.searchParams.set("business_id", `eq.${businessId}`);
  itemsUrl.searchParams.set("item_type", "eq.material");
  itemsUrl.searchParams.set("is_active", "eq.true");
  const response = await fetch(itemsUrl, { headers: { apikey: publishableKey, authorization: `Bearer ${accessToken}`, accept: "application/json" } });
  if (!response.ok) throw new Error("Approved material matching data is unavailable");
  const rows = await response.json();
  return Array.isArray(rows) ? rows as MaterialAliasItem[] : [];
}
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Method not allowed" }, { allow: "POST" });
  const accessToken = getHeader(event, "authorization").replace(/^Bearer\s+/i, "").trim(); if (!accessToken) return jsonResponse(401, { error: "Authentication required" });
  const contentLength = Number(getHeader(event, "content-length") || "0"); if (Number.isFinite(contentLength) && contentLength > 4_500_000) return jsonResponse(413, { error: "Job intake is too large" });
  try {
    const body = parseJsonBody(event) as IntakeRequest; const businessId = body.businessId?.trim() ?? ""; const text = body.text?.trim() ?? ""; const images = Array.isArray(body.images) ? body.images.slice(0, 3) : [];
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) throw new Error("Business is required"); if (text.length > 12000) throw new Error("Job description is too long"); if (!text && images.length === 0) throw new Error("Describe the job or add a photo");
    if (images.some((image) => typeof image !== "string" || image.length > 1_400_000 || !/^data:image\/(jpeg|png|webp);base64,/i.test(image))) throw new Error("One or more photos are not supported");
    if (!(await verifyUser(accessToken, businessId))) return jsonResponse(403, { error: "Business access denied" });
    const aliasItems = await fetchMaterialAliasItems(accessToken, businessId);
    const aliasResolution = resolveMaterialAliases(aliasItems, text);
    const apiKey = (process.env.OPENAI_API_KEY ?? "").trim(); if (!apiKey) return jsonResponse(503, { error: "AI intake is not configured yet" });
    const content: Array<Record<string, unknown>> = [{ type: "input_text", text: `Estimator description:\n${text || "No text supplied. Use photos only for qualitative observations."}` }]; for (const image of images) content.push({ type: "input_image", image_url: image, detail: "low" });
    const schema = { type: "object", additionalProperties: false, required: ["serviceType", "areaM2", "excavationDepthMm", "baseDepthMm", "beddingDepthMm", "edgingM", "accessNotes", "materialNotes", "demolitionNotes", "otherNotes", "requiresConfirmation"], properties: { serviceType: { type: ["string", "null"] }, areaM2: { type: ["number", "null"], minimum: 0 }, excavationDepthMm: { type: ["number", "null"], minimum: 0 }, baseDepthMm: { type: ["number", "null"], minimum: 0 }, beddingDepthMm: { type: ["number", "null"], minimum: 0 }, edgingM: { type: ["number", "null"], minimum: 0 }, accessNotes: { type: ["string", "null"] }, materialNotes: { type: ["string", "null"] }, demolitionNotes: { type: ["string", "null"] }, otherNotes: { type: "array", items: { type: "string" }, maxItems: 12 }, requiresConfirmation: { type: "array", items: { type: "string" }, maxItems: 12 } } };
    const openAIResponse = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify({ model: "gpt-5.6-luna", reasoning: { effort: "none" }, instructions: "You extract structured facts for an Australian paving estimator. Never calculate or suggest a price. Never infer numeric area, depth, length or quantity from a photo. Numeric measurements may only come from the estimator's text. Do not calculate area from length-by-width dimensions; the server performs that arithmetic deterministically. Explicit estimator text is authoritative over photo observations. If the estimator explicitly states access conditions or demolition scope, do not mark those fields for confirmation merely because a photo looks narrower or shows only part of the work. Photos may add non-conflicting qualitative observations about visible surface, access, demolition or material, but photo-derived facts remain unconfirmed. Keep notes short. Put every genuinely uncertain or photo-derived field name in requiresConfirmation.", input: [{ role: "user", content }], text: { format: { type: "json_schema", name: "quickquote_job_intake", strict: true, schema } }, max_output_tokens: 900 }) });
    const responseBody = await openAIResponse.json() as { output?: OpenAIOutput[]; error?: { message?: string } }; if (!openAIResponse.ok) { console.error("QuickQuote AI intake failed", openAIResponse.status, (responseBody.error?.message ?? "OpenAI request failed").slice(0, 240)); return jsonResponse(502, { error: "AI extraction failed. Try again or use manual entry." }); }
    const outputText = getOutputText(responseBody); if (!outputText) throw new Error("AI extraction returned no structured result"); let result = JSON.parse(outputText) as Record<string, unknown>;
    result = sanitizePhotoNumericNotes(result, text);
    result = applyPavingIntakeFacts(result, text);
    result.serviceType = classifyPavingService(typeof result.serviceType === "string" ? result.serviceType : null, text);
    result.materialNotes = applyMaterialAliasNotes(result.materialNotes, aliasResolution);
    const aliasConfirmations = aliasResolution.ambiguousSlots.map((slot) => `${slot}MaterialAlias`);
    if (aliasConfirmations.length) {
      const confirmations = Array.isArray(result.requiresConfirmation) ? result.requiresConfirmation.filter((item): item is string => typeof item === "string") : [];
      result.requiresConfirmation = [...new Set([...confirmations, ...aliasConfirmations])].slice(0, 12);
    }
    const calculated = extractAreaMeasurements(text);
    if (calculated.totalAreaM2 !== null) {
      result.areaM2 = calculated.totalAreaM2; result.measurements = calculated.measurements;
      const measurementNote = `Measurements: ${formatAreaMeasurements(calculated.measurements)}; Total: ${calculated.totalAreaM2.toFixed(2)} m²`;
      const otherNotes = Array.isArray(result.otherNotes) ? result.otherNotes.filter((item): item is string => typeof item === "string") : []; result.otherNotes = [measurementNote, ...otherNotes.filter((item) => !/^Measurements:/i.test(item))].slice(0, 12);
      const confirmations = Array.isArray(result.requiresConfirmation) ? result.requiresConfirmation.filter((item): item is string => typeof item === "string") : []; result.requiresConfirmation = confirmations.filter((item) => !/^areaM2\b/i.test(item.trim()));
    }
    return jsonResponse(200, { result });
  } catch (cause) { return jsonResponse(400, { error: (cause instanceof Error ? cause.message : "AI intake failed").slice(0, 300) }); }
}
