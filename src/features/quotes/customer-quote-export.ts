import { renderCustomerQuoteSvg } from "../../../lib/customer-quote-image.ts";
import { renderCustomerQuotePdf, type CustomerQuoteBundle } from "../../../lib/customer-quote-pdf.ts";
import { supabase } from "../../lib/supabase";
import { assertApprovedForCustomerDelivery } from "../quote-desk/approval";

const quotePdfBucket = "quickquote-quote-pdfs";

function quoteLabel(value: number | string): string {
  const numeric = Number(value);
  const raw = Number.isFinite(numeric) ? String(Math.trunc(numeric)).padStart(4, "0") : String(value).replace(/[^A-Za-z0-9_-]/g, "-");
  return `Q-${raw}`;
}

function fileBaseName(bundle: CustomerQuoteBundle): string {
  return `${quoteLabel(bundle.quote.quoteNumber)}-v${bundle.quote.versionNumber}`;
}

function assertBundle(bundle: CustomerQuoteBundle, businessId: string, quoteVersionId: string): void {
  if (bundle.schemaVersion !== 1) throw new Error("Unsupported customer quote bundle version");
  if (bundle.business.id !== businessId || bundle.quote.versionId !== quoteVersionId) {
    throw new Error("Quote export does not match the requested immutable version");
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function loadBundle(businessId: string, quoteVersionId: string): Promise<CustomerQuoteBundle> {
  const { data, error } = await supabase.rpc("api_get_quote_document_bundle_v2", {
    p_business_id: businessId,
    p_quote_version_id: quoteVersionId,
  });
  if (error || !data) throw new Error(error?.message ?? "Saved quote version is unavailable");
  const bundle = data as CustomerQuoteBundle;
  assertBundle(bundle, businessId, quoteVersionId);
  return bundle;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function existingPdfFile(bundle: CustomerQuoteBundle): Promise<File | null> {
  if (!bundle.pdf?.objectPath) return null;
  const { data, error } = await supabase.storage.from(bundle.pdf.bucketId).download(bundle.pdf.objectPath);
  if (error || !data) throw new Error("Saved quote PDF is unavailable");
  const bytes = new Uint8Array(await data.arrayBuffer());
  const checksum = await sha256Hex(bytes);
  if (checksum !== bundle.pdf.sha256Checksum || bytes.byteLength !== Number(bundle.pdf.byteSize)) {
    throw new Error("Saved quote PDF checksum does not match immutable metadata");
  }
  return new File([toArrayBuffer(bytes)], `${fileBaseName(bundle)}.pdf`, { type: "application/pdf" });
}

async function createImmutablePdfFile(bundle: CustomerQuoteBundle): Promise<File> {
  const existing = await existingPdfFile(bundle);
  if (existing) return existing;

  const bytes = renderCustomerQuotePdf(bundle);
  const checksum = await sha256Hex(bytes);
  const objectPath = `${bundle.business.id}/${bundle.quote.versionId}/${checksum}.pdf`;
  const pdfBuffer = toArrayBuffer(bytes);

  const { error: uploadError } = await supabase.storage.from(quotePdfBucket).upload(objectPath, pdfBuffer, {
    contentType: "application/pdf",
    upsert: false,
    cacheControl: "0",
  });

  if (uploadError) {
    const { data: stored, error: storedError } = await supabase.storage.from(quotePdfBucket).download(objectPath);
    if (storedError || !stored) throw new Error("Quote PDF could not be stored");
    const storedBytes = new Uint8Array(await stored.arrayBuffer());
    if (await sha256Hex(storedBytes) !== checksum || storedBytes.byteLength !== bytes.byteLength) {
      throw new Error("Existing quote PDF does not match immutable content");
    }
  }

  const { data: registered, error: registerError } = await supabase.rpc("api_register_quote_pdf", {
    p_business_id: bundle.business.id,
    p_quote_version_id: bundle.quote.versionId,
    p_sha256_checksum: checksum,
    p_byte_size: bytes.byteLength,
  });
  if (registerError || !registered) throw new Error(registerError?.message ?? "Quote PDF registration failed");

  return new File([pdfBuffer], `${fileBaseName(bundle)}.pdf`, { type: "application/pdf" });
}

export async function ensureCustomerQuotePdf(businessId: string, quoteVersionId: string): Promise<void> {
  const bundle = await loadBundle(businessId, quoteVersionId);
  await createImmutablePdfFile(bundle);
}

async function svgToJpegFile(bundle: CustomerQuoteBundle): Promise<File> {
  const rendered = renderCustomerQuoteSvg(bundle);
  const svgBlob = new Blob([rendered.svg], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Quote JPEG could not render"));
      element.src = svgUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Quote JPEG canvas is unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, rendered.width, rendered.height);
    context.drawImage(image, 0, 0, rendered.width, rendered.height);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Quote JPEG could not be created")), "image/jpeg", 0.92);
    });
    return new File([jpegBlob], `${fileBaseName(bundle)}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function downloadCustomerQuotePdf(businessId: string, quoteVersionId: string): Promise<void> {
  await assertApprovedForCustomerDelivery(businessId, quoteVersionId);
  const bundle = await loadBundle(businessId, quoteVersionId);
  const file = await createImmutablePdfFile(bundle);
  saveFile(file);
}

export async function downloadCustomerQuoteJpeg(businessId: string, quoteVersionId: string): Promise<void> {
  await assertApprovedForCustomerDelivery(businessId, quoteVersionId);
  const bundle = await loadBundle(businessId, quoteVersionId);
  const file = await svgToJpegFile(bundle);
  saveFile(file);
}

export async function shareCustomerQuoteFiles(businessId: string, quoteVersionId: string): Promise<"shared" | "downloaded"> {
  await assertApprovedForCustomerDelivery(businessId, quoteVersionId);
  const bundle = await loadBundle(businessId, quoteVersionId);
  const [pdf, jpeg] = await Promise.all([
    createImmutablePdfFile(bundle),
    svgToJpegFile(bundle),
  ]);
  const files = [pdf, jpeg];

  if (typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files }))) {
    try {
      await navigator.share({
        title: `${quoteLabel(bundle.quote.quoteNumber)} - ${bundle.branding?.displayName || bundle.business.displayName}`,
        text: `Quote ${quoteLabel(bundle.quote.quoteNumber)} from ${bundle.branding?.displayName || bundle.business.displayName}`,
        files,
      });
      return "shared";
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return "shared";
    }
  }

  saveFile(pdf);
  saveFile(jpeg);
  return "downloaded";
}
