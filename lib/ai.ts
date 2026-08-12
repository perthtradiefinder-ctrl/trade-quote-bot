export type PhotoObservation = {
  summary: string;
  observedItems: string[];
  risks: string[];
  quantityHints: { item: string; value: number | null; unit: string; confidence: "low" | "medium" | "high" }[];
  needsConfirmation: string[];
};

export type QuoteDraftInput = {
  clientName?: string;
  jobLabel?: string;
  transcript: string;
  observations: PhotoObservation[];
  pricedLines: {
    item: string;
    unit: string;
    quantity: number | null;
    rateExGst: number;
    lineTotalExGst: number | null;
    notes?: string;
  }[];
  subtotalExGst: number;
  gst: number;
  totalIncGst: number;
  needsConfirmation: string[];
};

export type QuoteDraft = {
  customerMessage: string;
  internalNotes: string[];
  assumptions: string[];
  needsConfirmation: string[];
};

export type ReceiptOcrResult = {
  vendor: string | null;
  date: string | null;
  totalIncGst: number | null;
  gst: number | null;
  category: string | null;
  confidence: "low" | "medium" | "high";
  notes: string[];
};

function apiKey(): string | null {
  return Netlify.env.get("OPENAI_API_KEY") || process.env.OPENAI_API_KEY || null;
}

function ensureKey(): string {
  const key = apiKey();
  if (!key) throw new Error("OPENAI_API_KEY is not set");
  return key;
}

function asDataUrl(mimeType: string, buffer: ArrayBuffer): string {
  return `data:${mimeType};base64,${Buffer.from(buffer).toString("base64")}`;
}

function stripJsonFence(text: string): string {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
}

async function chatJson<T>(prompt: string, image?: { mimeType: string; buffer: ArrayBuffer }): Promise<T> {
  const content: unknown[] = [{ type: "text", text: prompt }];
  if (image) {
    content.push({ type: "image_url", image_url: { url: asDataUrl(image.mimeType, image.buffer) } });
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ensureKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content }],
    }),
  });

  if (!res.ok) throw new Error(`OpenAI request failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenAI response did not include content");
  return JSON.parse(stripJsonFence(text)) as T;
}

export async function transcribeVoice(buffer: ArrayBuffer, filename: string, mimeType: string): Promise<string> {
  const form = new FormData();
  form.set("model", "whisper-1");
  form.set("file", new Blob([buffer], { type: mimeType }), filename);

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${ensureKey()}` },
    body: form,
  });

  if (!res.ok) throw new Error(`OpenAI transcription failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return String(data.text ?? "").trim();
}

export async function observePavingPhoto(buffer: ArrayBuffer, mimeType: string): Promise<PhotoObservation> {
  return chatJson<PhotoObservation>(
    [
      "You are assisting a Western Australian paving estimator.",
      "Observe the job-site image only. Do not invent measurements or prices.",
      "Return JSON with keys: summary, observedItems, risks, quantityHints, needsConfirmation.",
      "quantityHints must include item, value, unit, confidence. Use null when not visually measurable.",
      "Focus on paving scope: area, substrate, access, cuts, edges, drainage, waste, repairs, lifting, compaction, sand, pavers.",
    ].join("\n"),
    { buffer, mimeType }
  );
}

export async function draftQuote(input: QuoteDraftInput): Promise<QuoteDraft> {
  return chatJson<QuoteDraft>(
    [
      "You draft customer-facing paving quote text for contractor review in Western Australia.",
      "AI must not set final prices. Use only the pricedLines and totals supplied by the deterministic pricing engine.",
      "Return JSON with keys: customerMessage, internalNotes, assumptions, needsConfirmation.",
      "Customer message should be professional, concise, and say it is a draft pending contractor confirmation when measurements are missing.",
      "Mention GST only using the supplied totals.",
      JSON.stringify(input),
    ].join("\n")
  );
}

export async function extractReceipt(buffer: ArrayBuffer, mimeType: string): Promise<ReceiptOcrResult> {
  return chatJson<ReceiptOcrResult>(
    [
      "Extract bookkeeping fields from this Australian receipt image.",
      "Return JSON with keys: vendor, date, totalIncGst, gst, category, confidence, notes.",
      "Use null for fields you cannot read. Categories should be short MYOB/Xero-style expense labels.",
      "If the image is blurry or not a receipt, confidence must be low and notes must explain what needs review.",
    ].join("\n"),
    { buffer, mimeType }
  );
}

export function hasOpenAiKey(): boolean {
  return Boolean(apiKey());
}
