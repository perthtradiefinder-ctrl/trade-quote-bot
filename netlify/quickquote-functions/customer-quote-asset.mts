import { createHash } from "node:crypto";
import type { Config } from "@netlify/functions";

import { isValidCustomerResponseToken } from "../../lib/customer-response.ts";

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
}
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow" } });
}
function tokenHash(token: string): string { return createHash("sha256").update(token, "utf8").digest("hex"); }
function storagePath(bucketId: string, objectPath: string): string { return [bucketId, ...objectPath.split("/")].map((part) => encodeURIComponent(part)).join("/"); }

export default async function customerQuoteAsset(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Method not allowed" });
  try {
    const body = await request.json() as { token?: string; assetKind?: string };
    const token = String(body.token ?? "").trim();
    const assetKind = String(body.assetKind ?? "").trim().toLowerCase();
    if (!isValidCustomerResponseToken(token) || !["before", "concept", "logo"].includes(assetKind)) return json(400, { error: "Customer quote asset is unavailable" });

    const supabaseUrl = env("VITE_SUPABASE_URL").replace(/\/$/, "");
    const serviceKey = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY");
    if (!supabaseUrl || !serviceKey) return json(503, { error: "Customer quote asset service is not configured" });

    const hash = tokenHash(token);
    const functionName = assetKind === "logo" ? "service_get_customer_quote_brand_asset_by_token" : "service_get_customer_quote_visual_asset_by_token";
    const rpcBody = assetKind === "logo" ? { p_token_hash: hash } : { p_token_hash: hash, p_asset_kind: assetKind };
    const rpcResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
      method: "POST",
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
      body: JSON.stringify(rpcBody),
    });
    const asset = await rpcResponse.json().catch(() => null) as { bucketId?: string; objectPath?: string; mimeType?: string } | null;
    if (!rpcResponse.ok || !asset?.bucketId || !asset.objectPath || !asset.mimeType?.startsWith("image/")) return json(404, { error: "Customer quote asset is unavailable" });

    const storageResponse = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/${storagePath(asset.bucketId, asset.objectPath)}`, {
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
    });
    if (!storageResponse.ok) return json(404, { error: "Customer quote asset is unavailable" });
    const bytes = await storageResponse.arrayBuffer();
    if (bytes.byteLength < 1 || bytes.byteLength > 10 * 1024 * 1024) return json(404, { error: "Customer quote asset is unavailable" });
    return new Response(bytes, { status: 200, headers: { "content-type": asset.mimeType, "content-length": String(bytes.byteLength), "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow" } });
  } catch {
    return json(404, { error: "Customer quote asset is unavailable" });
  }
}

export const config: Config = { path: "/api/customer-quote-asset" };
