import { Buffer } from "node:buffer";
import { getDeployStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

declare const Netlify: {
  env: { get(name: string): string | undefined };
  context?: { deploy?: { context?: string } };
};

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

type LeadPayload = {
  source?: string;
  projectType?: string;
  existingSurface?: string;
  measuredAreaM2?: number;
  wastePercent?: number;
  orderAreaM2?: number;
  paver?: { id?: string; name?: string; colour?: string; size?: string; guidePricePerM2?: number };
  pattern?: string;
  guideMaterialTotal?: number;
  previewType?: "concept" | "ai";
  contact?: { name?: string; suburb?: string; phone?: string; email?: string };
  notes?: string;
  sourceImageDataUrl?: string;
  previewImageDataUrl?: string;
};

type NormalizedLead = {
  source: string;
  projectType: string;
  existingSurface: string | null;
  measuredAreaM2: number;
  wastePercent: number;
  orderAreaM2: number;
  paver: {
    id: string | null;
    name: string;
    colour: string;
    size: string | null;
    guidePricePerM2: number | null;
  };
  pattern: string | null;
  guideMaterialTotal: number | null;
  previewType: "concept" | "ai";
  contact: { name: string; suburb: string; phone: string | null; email: string | null };
  notes: string | null;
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

function deployContext(): string {
  return (Netlify.context?.deploy?.context ?? env("CONTEXT") ?? "").trim() || "unknown";
}

export function storageMode(): "production-supabase" | "preview-deploy-blobs" {
  if (env("MAKEOVER_PREVIEW_ONLY") === "1") return "preview-deploy-blobs";
  return deployContext() === "production" ? "production-supabase" : "preview-deploy-blobs";
}

function text(value: unknown, max = 250): string {
  return typeof value === "string" ? value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max) : "";
}

function finite(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function decodeDataUrl(value: string): { bytes: Buffer; mime: string; ext: string } | null {
  const match = /^data:(image\/(jpeg|png|webp));base64,(.+)$/s.exec(value);
  if (!match) return null;
  const bytes = Buffer.from(match[3], "base64");
  if (bytes.length > 4_000_000) throw new Error("Image is too large");
  const subtype = match[2] === "jpeg" ? "jpg" : match[2];
  return { bytes, mime: match[1], ext: subtype };
}

function productionStorageConfig(): { url: string; key: string } | null {
  const url = env("SUPABASE_URL") || env("VITE_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY");
  return url && key ? { url, key } : null;
}

function normalize(body: LeadPayload): NormalizedLead | Response {
  const name = text(body.contact?.name, 120);
  const suburb = text(body.contact?.suburb, 120);
  const phone = text(body.contact?.phone, 80);
  const email = text(body.contact?.email, 180);
  if (!name || !suburb || (!phone && !email)) {
    return respond(400, { error: "Name, suburb and either mobile or email are required" });
  }

  const projectType = text(body.projectType, 80);
  const paverName = text(body.paver?.name, 160);
  const paverColour = text(body.paver?.colour, 120);
  if (!projectType || !paverName || !paverColour) {
    return respond(400, { error: "Project type and paver selection are required" });
  }

  const measured = finite(body.measuredAreaM2);
  const waste = finite(body.wastePercent, 7);
  const orderArea = finite(body.orderAreaM2);
  if (measured <= 0 || orderArea <= 0 || waste < 0 || waste > 30) {
    return respond(400, { error: "Valid measurements are required" });
  }

  return {
    source: text(body.source, 100) || "perth_outdoor_selector_makeover_v1",
    projectType,
    existingSurface: text(body.existingSurface, 100) || null,
    measuredAreaM2: measured,
    wastePercent: waste,
    orderAreaM2: orderArea,
    paver: {
      id: text(body.paver?.id, 120) || null,
      name: paverName,
      colour: paverColour,
      size: text(body.paver?.size, 100) || null,
      guidePricePerM2: finite(body.paver?.guidePricePerM2) || null,
    },
    pattern: text(body.pattern, 80) || null,
    guideMaterialTotal: finite(body.guideMaterialTotal) || null,
    previewType: body.previewType === "ai" ? "ai" : "concept",
    contact: { name, suburb, phone: phone || null, email: email || null },
    notes: text(body.notes, 2000) || null,
  };
}

async function storePreviewLead(body: LeadPayload, lead: NormalizedLead, context: string): Promise<Response> {
  const projectId = crypto.randomUUID();
  const leadId = crypto.randomUUID();
  const store = getDeployStore("makeover-preview-leads");
  const media: Record<string, string> = {};

  for (const [label, value] of [["source", body.sourceImageDataUrl], ["preview", body.previewImageDataUrl]] as const) {
    if (!value) continue;
    const decoded = decodeDataUrl(value);
    if (!decoded) continue;
    const key = `${projectId}/${label}.${decoded.ext}`;
    await store.set(key, new Blob([new Uint8Array(decoded.bytes)], { type: decoded.mime }));
    media[label] = key;
  }

  await store.setJSON(`${projectId}/lead.json`, {
    projectId,
    leadId,
    environment: context,
    createdAt: new Date().toISOString(),
    ...lead,
    media,
  });

  return respond(201, {
    projectId,
    leadId,
    stored: true,
    environment: context,
    storage: "netlify-deploy-blobs",
  });
}

async function storeProductionLead(body: LeadPayload, lead: NormalizedLead): Promise<Response> {
  const storage = productionStorageConfig();
  if (!storage) {
    return respond(503, { error: "QuickQuote lead storage is not configured", code: "MAKEOVER_STORAGE_NOT_CONFIGURED" });
  }

  const supabase = createClient(storage.url, storage.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const projectInsert = {
    source: lead.source,
    project_type: lead.projectType,
    existing_surface: lead.existingSurface,
    measured_area_m2: lead.measuredAreaM2,
    waste_percent: lead.wastePercent,
    order_area_m2: lead.orderAreaM2,
    pattern: lead.pattern,
    paver_code: lead.paver.id,
    paver_name: lead.paver.name,
    paver_colour: lead.paver.colour,
    paver_size: lead.paver.size,
    public_guide_price_per_m2: lead.paver.guidePricePerM2,
    guide_material_total: lead.guideMaterialTotal,
    preview_type: lead.previewType,
    status: "QUOTE_REQUESTED",
  };

  const { data: project, error: projectError } = await supabase
    .from("makeover_projects")
    .insert(projectInsert)
    .select("id")
    .single();
  if (projectError || !project) throw new Error(projectError?.message ?? "Unable to create makeover project");

  const uploads: Record<string, string> = {};
  for (const [label, value] of [["source", body.sourceImageDataUrl], ["preview", body.previewImageDataUrl]] as const) {
    if (!value) continue;
    const decoded = decodeDataUrl(value);
    if (!decoded) continue;
    const objectPath = `${project.id}/${label}.${decoded.ext}`;
    const { error } = await supabase.storage.from("makeover-media").upload(objectPath, decoded.bytes, {
      contentType: decoded.mime,
      upsert: false,
    });
    if (!error) uploads[label] = objectPath;
    else console.error("Makeover media upload failed", label, error.message.slice(0, 200));
  }

  if (uploads.source || uploads.preview) {
    const { error } = await supabase.from("makeover_projects").update({
      source_image_path: uploads.source ?? null,
      preview_image_path: uploads.preview ?? null,
      updated_at: new Date().toISOString(),
    }).eq("id", project.id);
    if (error) console.error("Makeover media path update failed", error.message.slice(0, 200));
  }

  const { data: storedLead, error: leadError } = await supabase
    .from("makeover_leads")
    .insert({
      project_id: project.id,
      name: lead.contact.name,
      suburb: lead.contact.suburb,
      phone: lead.contact.phone,
      email: lead.contact.email,
      notes: lead.notes,
    })
    .select("id")
    .single();
  if (leadError || !storedLead) throw new Error(leadError?.message ?? "Unable to create makeover lead");

  return respond(201, {
    projectId: project.id,
    leadId: storedLead.id,
    stored: true,
    environment: "production",
    storage: "supabase",
  });
}

export default async function submitMakeoverLead(req: Request, _context: Context): Promise<Response> {
  if (req.method !== "POST") return respond(405, { error: "Method not allowed" }, { allow: "POST" });

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 5_500_000) {
    return respond(413, { error: "Lead request is too large" });
  }

  try {
    const raw = await req.text();
    if (raw.length > 5_500_000) return respond(413, { error: "Lead request is too large" });
    const body = (raw.trim() ? JSON.parse(raw) : {}) as LeadPayload;
    const normalized = normalize(body);
    if (normalized instanceof Response) return normalized;

    const context = deployContext();
    if (storageMode() === "preview-deploy-blobs") {
      return await storePreviewLead(body, normalized, context);
    }
    return await storeProductionLead(body, normalized);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Lead handoff failed";
    console.error("Makeover lead handoff failed", message.slice(0, 240));
    return respond(502, { error: "Lead handoff failed. The request remains saved on this device." });
  }
}

export const config: Config = {
  path: "/api/submit-makeover-lead",
};
