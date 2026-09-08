import { Buffer } from "node:buffer";
import type { Config, Context } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

declare const Netlify: {
  env: { get(name: string): string | undefined };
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

function respond(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...jsonHeaders, ...headers },
  });
}

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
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

function storageConfig(): { url: string; key: string; context: string } | null {
  const context = env("CONTEXT") || "unknown";

  if (context !== "production") {
    const url = env("MAKEOVER_PREVIEW_SUPABASE_URL");
    const key = env("MAKEOVER_PREVIEW_SUPABASE_SERVICE_ROLE_KEY");
    return url && key ? { url, key, context } : null;
  }

  const url = env("SUPABASE_URL") || env("VITE_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY");
  return url && key ? { url, key, context } : null;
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

    const storage = storageConfig();
    if (!storage) {
      return respond(503, {
        error: "Preview lead storage is not connected yet; this request remains saved on this device.",
        code: "MAKEOVER_PREVIEW_STORAGE_NOT_CONFIGURED",
      });
    }

    const supabase = createClient(storage.url, storage.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const projectInsert = {
      source: text(body.source, 100) || "perth_outdoor_selector_makeover_v1",
      project_type: projectType,
      existing_surface: text(body.existingSurface, 100) || null,
      measured_area_m2: measured,
      waste_percent: waste,
      order_area_m2: orderArea,
      pattern: text(body.pattern, 80) || null,
      paver_code: text(body.paver?.id, 120) || null,
      paver_name: paverName,
      paver_colour: paverColour,
      paver_size: text(body.paver?.size, 100) || null,
      public_guide_price_per_m2: finite(body.paver?.guidePricePerM2) || null,
      guide_material_total: finite(body.guideMaterialTotal) || null,
      preview_type: body.previewType === "ai" ? "ai" : "concept",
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

    const { data: lead, error: leadError } = await supabase
      .from("makeover_leads")
      .insert({
        project_id: project.id,
        name,
        suburb,
        phone: phone || null,
        email: email || null,
        notes: text(body.notes, 2000) || null,
      })
      .select("id")
      .single();
    if (leadError || !lead) throw new Error(leadError?.message ?? "Unable to create makeover lead");

    return respond(201, { projectId: project.id, leadId: lead.id, stored: true, environment: storage.context });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Lead handoff failed";
    console.error("Makeover lead handoff failed", message.slice(0, 240));
    return respond(502, { error: "Lead handoff failed. The request remains saved on this device." });
  }
}

export const config: Config = {
  path: "/api/submit-makeover-lead",
};
