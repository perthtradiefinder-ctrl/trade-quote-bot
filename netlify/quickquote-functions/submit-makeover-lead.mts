import { Buffer } from "node:buffer";
import { createClient } from "@supabase/supabase-js";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

type LambdaEvent = {
  httpMethod?: string;
  body?: string | null;
  isBase64Encoded?: boolean;
};

type LambdaResponse = { statusCode: number; headers: Record<string, string>; body: string };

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

function respond(statusCode: number, body: unknown): LambdaResponse {
  return { statusCode, headers: jsonHeaders, body: JSON.stringify(body) };
}

function parse(event: LambdaEvent): LeadPayload {
  const raw = event.body ?? "";
  const text = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  if (text.length > 10_000_000) throw new Error("Lead request is too large");
  return text ? JSON.parse(text) : {};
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
  if (bytes.length > 5_500_000) throw new Error("Image is too large");
  const subtype = match[2] === "jpeg" ? "jpg" : match[2];
  return { bytes, mime: match[1], ext: subtype };
}

export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  if (event.httpMethod !== "POST") return respond(405, { error: "Method not allowed" });

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return respond(503, { error: "QuickQuote lead storage is not connected yet", code: "MAKEOVER_STORAGE_NOT_CONFIGURED" });
  }

  try {
    const body = parse(event);
    const name = text(body.contact?.name, 120);
    const suburb = text(body.contact?.suburb, 120);
    const phone = text(body.contact?.phone, 80);
    const email = text(body.contact?.email, 180);
    if (!name || !suburb || (!phone && !email)) return respond(400, { error: "Name, suburb and either mobile or email are required" });

    const projectType = text(body.projectType, 80);
    const paverName = text(body.paver?.name, 160);
    const paverColour = text(body.paver?.colour, 120);
    if (!projectType || !paverName || !paverColour) return respond(400, { error: "Project type and paver selection are required" });

    const measured = finite(body.measuredAreaM2);
    const waste = finite(body.wastePercent, 7);
    const orderArea = finite(body.orderAreaM2);
    if (measured <= 0 || orderArea <= 0 || waste < 0 || waste > 30) return respond(400, { error: "Valid measurements are required" });

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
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
    }

    if (uploads.source || uploads.preview) {
      await supabase.from("makeover_projects").update({
        source_image_path: uploads.source ?? null,
        preview_image_path: uploads.preview ?? null,
        updated_at: new Date().toISOString(),
      }).eq("id", project.id);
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

    return respond(201, { projectId: project.id, leadId: lead.id, stored: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Lead handoff failed";
    return respond(400, { error: message.slice(0, 300) });
  }
}
