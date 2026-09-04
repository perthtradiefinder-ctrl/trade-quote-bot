import { createHash, createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { renderCustomerQuotePdf, type CustomerQuoteBundle } from "../../lib/customer-quote-pdf.ts";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

const quotePdfBucket = "quickquote-quote-pdfs";

type SendQuoteRequest = {
  businessId?: string;
  quoteVersionId?: string;
  idempotencyKey?: string;
  recipientName?: string;
  recipientEmail?: string;
};

type DeliveryPreparation = {
  deliveryId: string;
  tokenId: string;
  tokenHash: string;
  expiresAt: string;
  status: "prepared" | "sent" | "failed";
  providerMessageId?: string | null;
};

function env(name: string): string {
  return (Netlify.env.get(name) ?? "").trim();
}

function cleanUrl(value: string): string {
  return value.trim().replace(/\/$/, "");
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function sha256Hex(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function deriveRawToken(secret: string, request: Required<Pick<SendQuoteRequest, "businessId" | "quoteVersionId" | "idempotencyKey" | "recipientEmail">>): string {
  return createHmac("sha256", secret)
    .update(`quickquote-delivery-v1\n${request.businessId}\n${request.quoteVersionId}\n${request.idempotencyKey}\n${request.recipientEmail.toLowerCase()}`)
    .digest("hex");
}

function quoteLabel(value: number | string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `Q-${String(Math.trunc(numeric)).padStart(4, "0")}` : `Q-${String(value)}`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createUserClient(supabaseUrl: string, publishableKey: string, accessToken: string) {
  return createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

function createAdminClient(supabaseUrl: string, secretKey: string) {
  return createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function getImmutablePdf(
  bundle: CustomerQuoteBundle,
  userClient: ReturnType<typeof createUserClient>,
  adminClient: ReturnType<typeof createAdminClient>,
): Promise<{ bytes: Uint8Array; checksum: string; objectPath: string }> {
  if (bundle.pdf?.objectPath) {
    const { data, error } = await adminClient.storage.from(bundle.pdf.bucketId).download(bundle.pdf.objectPath);
    if (error || !data) throw new Error("Saved quote PDF is unavailable");
    const bytes = new Uint8Array(await data.arrayBuffer());
    const checksum = sha256Hex(bytes);
    if (checksum !== bundle.pdf.sha256Checksum || bytes.byteLength !== Number(bundle.pdf.byteSize)) {
      throw new Error("Saved quote PDF checksum does not match immutable metadata");
    }
    return { bytes, checksum, objectPath: bundle.pdf.objectPath };
  }

  const bytes = renderCustomerQuotePdf(bundle);
  const checksum = sha256Hex(bytes);
  const objectPath = `${bundle.business.id}/${bundle.quote.versionId}/${checksum}.pdf`;

  const { error: uploadError } = await adminClient.storage.from(quotePdfBucket).upload(objectPath, bytes, {
    contentType: "application/pdf",
    upsert: false,
    cacheControl: "0",
  });

  if (uploadError) {
    const { data: existing, error: downloadError } = await adminClient.storage.from(quotePdfBucket).download(objectPath);
    if (downloadError || !existing) throw new Error("Quote PDF could not be stored");
    const existingBytes = new Uint8Array(await existing.arrayBuffer());
    if (sha256Hex(existingBytes) !== checksum) throw new Error("Existing quote PDF does not match immutable content");
  }

  const { data: registered, error: registerError } = await userClient.rpc("api_register_quote_pdf", {
    p_business_id: bundle.business.id,
    p_quote_version_id: bundle.quote.versionId,
    p_sha256_checksum: checksum,
    p_byte_size: bytes.byteLength,
  });
  if (registerError || !registered) throw new Error(registerError?.message ?? "Quote PDF registration failed");

  return { bytes, checksum, objectPath };
}

async function markDeliveryFailed(
  adminClient: ReturnType<typeof createAdminClient>,
  businessId: string,
  deliveryId: string,
  errorCode: string,
): Promise<void> {
  const { error } = await adminClient.rpc("api_fail_quote_delivery", {
    p_business_id: businessId,
    p_delivery_id: deliveryId,
    p_error_code: errorCode,
  });
  if (error) console.error("QuickQuote delivery failure audit could not be recorded", error.message);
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

  try {
    const body = await request.json() as SendQuoteRequest;
    const businessId = body.businessId?.trim() ?? "";
    const quoteVersionId = body.quoteVersionId?.trim() ?? "";
    const idempotencyKey = body.idempotencyKey?.trim() ?? "";
    const recipientName = body.recipientName?.trim() ?? "";
    const recipientEmail = body.recipientEmail?.trim().toLowerCase() ?? "";

    if (!isUuid(businessId) || !isUuid(quoteVersionId) || !isUuid(idempotencyKey)) throw new Error("Quote delivery identifiers are invalid");
    if (recipientName.length < 2 || recipientName.length > 160 || !isEmail(recipientEmail)) throw new Error("Quote recipient is invalid");

    const supabaseUrl = cleanUrl(env("VITE_SUPABASE_URL"));
    const publishableKey = env("VITE_SUPABASE_PUBLISHABLE_KEY");
    const secretKey = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SECTET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
    const resendApiKey = env("RESEND_API_KEY");
    const fromAddress = env("QUOTE_EMAIL_FROM");
    const publicBaseUrl = cleanUrl(env("QUOTE_PUBLIC_BASE_URL") || env("URL"));

    if (!supabaseUrl || !publishableKey) return new Response(JSON.stringify({ error: "Supabase server configuration is unavailable" }), { status: 503, headers: jsonHeaders });
    if (!secretKey || !resendApiKey || !fromAddress || !publicBaseUrl) {
      return new Response(JSON.stringify({ error: "Quote delivery is not fully configured yet" }), { status: 503, headers: jsonHeaders });
    }

    const userClient = createUserClient(supabaseUrl, publishableKey, accessToken);
    const adminClient = createAdminClient(supabaseUrl, secretKey);

    const { data: bundleData, error: bundleError } = await userClient.rpc("api_get_quote_document_bundle", {
      p_business_id: businessId,
      p_quote_version_id: quoteVersionId,
    });
    if (bundleError || !bundleData) {
      const status = bundleError?.code === "42501" ? 403 : 400;
      return new Response(JSON.stringify({ error: "Quote version is unavailable for delivery" }), { status, headers: jsonHeaders });
    }
    const bundle = bundleData as CustomerQuoteBundle;
    if (bundle.business.id !== businessId || bundle.quote.versionId !== quoteVersionId) throw new Error("Quote delivery bundle does not match the requested immutable version");

    const pdf = await getImmutablePdf(bundle, userClient, adminClient);
    const rawToken = deriveRawToken(secretKey, { businessId, quoteVersionId, idempotencyKey, recipientEmail });
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    const { data: preparedData, error: prepareError } = await userClient.rpc("api_prepare_quote_delivery", {
      p_business_id: businessId,
      p_quote_version_id: quoteVersionId,
      p_idempotency_key: idempotencyKey,
      p_delivery_id: randomUUID(),
      p_token_id: randomUUID(),
      p_token_hash: tokenHash,
      p_token_expires_at: expiresAt,
      p_recipient_name: recipientName,
      p_recipient_email: recipientEmail,
    });
    if (prepareError || !preparedData) {
      const status = prepareError?.code === "42501" ? 403 : prepareError?.code === "55000" ? 409 : 400;
      return new Response(JSON.stringify({ error: prepareError?.message ?? "Quote delivery could not be prepared" }), { status, headers: jsonHeaders });
    }
    const prepared = preparedData as DeliveryPreparation;
    const publicUrl = `${publicBaseUrl}/q/${rawToken}`;

    if (prepared.status === "sent") {
      return new Response(JSON.stringify({ deliveryId: prepared.deliveryId, status: "sent", publicUrl }), { status: 200, headers: jsonHeaders });
    }

    const subject = `${quoteLabel(bundle.quote.quoteNumber)} from ${bundle.business.displayName}`;
    const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.5"><p>Hi ${escapeHtml(recipientName)},</p><p>Your quote <strong>${escapeHtml(quoteLabel(bundle.quote.quoteNumber))}</strong> from ${escapeHtml(bundle.business.displayName)} is ready.</p><p><a href="${escapeHtml(publicUrl)}">View your secure quote</a></p><p>A PDF copy of the exact saved quote version is attached.</p><p>Regards,<br>${escapeHtml(bundle.business.displayName)}</p></body></html>`;

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${resendApiKey}`,
        "content-type": "application/json",
        "Idempotency-Key": `quickquote-delivery/${prepared.deliveryId}`,
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [recipientEmail],
        subject,
        html,
        attachments: [{
          filename: `${quoteLabel(bundle.quote.quoteNumber)}.pdf`,
          content: Buffer.from(pdf.bytes).toString("base64"),
        }],
      }),
    });

    const resendBody = await resendResponse.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
    if (!resendResponse.ok || !resendBody.id) {
      console.error("QuickQuote Resend delivery failed", resendResponse.status, resendBody.name ?? "provider_error");
      await markDeliveryFailed(adminClient, businessId, prepared.deliveryId, `RESEND_${resendResponse.status}`);
      return new Response(JSON.stringify({ error: "Quote email could not be sent. Retry uses the same delivery attempt." }), { status: 502, headers: jsonHeaders });
    }

    const { data: completed, error: completeError } = await adminClient.rpc("api_complete_quote_delivery", {
      p_business_id: businessId,
      p_delivery_id: prepared.deliveryId,
      p_provider_message_id: resendBody.id,
    });
    if (completeError || !completed) {
      console.error("QuickQuote provider sent email but delivery completion failed", completeError?.message ?? "unknown completion error");
      return new Response(JSON.stringify({ error: "Email was accepted by the provider but delivery confirmation is pending. Retry safely with the same attempt." }), { status: 502, headers: jsonHeaders });
    }

    return new Response(JSON.stringify({
      deliveryId: prepared.deliveryId,
      status: "sent",
      publicUrl,
      pdfChecksum: pdf.checksum,
      pdfObjectPath: pdf.objectPath,
    }), { status: 200, headers: jsonHeaders });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Quote delivery failed";
    return new Response(JSON.stringify({ error: message.slice(0, 300) }), { status: 400, headers: jsonHeaders });
  }
}

export const config = { path: "/api/send-quote" };
