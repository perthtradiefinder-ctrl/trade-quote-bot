import type { Context, Config } from "@netlify/functions";
import {
  sendMessage,
  answerCallbackQuery,
  downloadTelegramFile,
  guessMimeType,
  type InlineButton,
} from "../../lib/telegram.ts";
import { getState, setState, clearState, type ChatState } from "../../lib/state.ts";
import {
  createFolder,
  listChildFolders,
  uploadFile,
  uploadTextFile,
  getClients,
  addClientRow,
  getOrCreateMonthlyExpenseFolder,
  ensureReceiptsSubfolder,
  getRateCard,
  appendQuoteDraftRows,
  appendReceiptRows,
  type RateCardItem,
} from "../../lib/google.ts";
import {
  draftQuote,
  extractReceipt,
  hasOpenAiKey,
  observePavingPhoto,
  transcribeVoice,
  type PhotoObservation,
} from "../../lib/ai.ts";
import {
  PRICING_ENGINE_VERSION,
  audDollarsToCents,
  calculateQuote,
  centsToAudNumber,
  formatAudCents,
  type PricingLineInput,
  type PricingResult,
} from "../../lib/pricing.ts";
import {
  loadQuotePricingContext,
  persistQuoteDraft,
  quoteStoreConfigFromEnv,
  type QuotePricingContext,
} from "../../lib/quote-repository.ts";

function isAllowed(chatId: number): boolean {
  const allowed = Netlify.env.get("TELEGRAM_ALLOWED_CHAT_ID");
  if (!allowed) return true; // not locked down yet
  return String(chatId) === allowed;
}

async function showMainMenu(chatId: number) {
  const buttons: InlineButton[][] = [
    [{ text: "📸 New Job Quote", callback_data: "menu:job" }],
    [{ text: "🧾 Add Receipt", callback_data: "menu:receipt" }],
  ];
  const lockNotice = Netlify.env.get("TELEGRAM_ALLOWED_CHAT_ID")
    ? ""
    : `\n\n<i>Your chat ID is ${chatId} — add it as TELEGRAM_ALLOWED_CHAT_ID in Netlify to lock the bot to just you.</i>`;
  await sendMessage(chatId, `What do you need?${lockNotice}`, buttons);
}

async function showClientPicker(chatId: number, flow: "job" | "receipt") {
  const clients = await getClients();
  const buttons: InlineButton[][] = clients.map((c) => [
    { text: c.name, callback_data: `c:${c.folderId}:${flow}` },
  ]);
  buttons.push([{ text: "➕ New Client", callback_data: `newclient:${flow}` }]);
  if (flow === "receipt") {
    buttons.push([{ text: "🧾 General Expense (no client)", callback_data: "general:receipt" }]);
  }
  await sendMessage(chatId, "Which client is this for?", buttons);
}

async function startJobLabelStep(chatId: number, clientFolderId: string, clientName?: string) {
  await setState(chatId, {
    step: "awaiting_job_label",
    flow: "job",
    clientName,
    clientFolderId,
  });
  await sendMessage(chatId, "What's this job? (short label, e.g. 'Driveway repair')");
}

async function showJobFolderPicker(chatId: number, clientFolderId: string) {
  const jobs = await listChildFolders(clientFolderId, 5);
  if (jobs.length === 0) {
    await clearState(chatId);
    await sendMessage(
      chatId,
      "This client doesn't have any job folders yet — start a New Job Quote first, then add receipts to it."
    );
    return;
  }
  const buttons: InlineButton[][] = jobs.map((j) => [
    { text: j.name ?? "Untitled job", callback_data: `jf:${j.id}` },
  ]);
  await sendMessage(chatId, "Which job is this receipt for?", buttons);
}

async function beginCollectingReceipt(chatId: number, targetFolderId: string) {
  const current = await getState(chatId);
  await setState(chatId, {
    ...current,
    step: "collecting_receipt",
    flow: "receipt",
    targetFolderId,
    filesReceived: 0,
    files: [],
  });
  await sendMessage(
    chatId,
    "Send the receipt photo now. Tap Done when finished.",
    [[{ text: "✅ Done", callback_data: "done" }]]
  );
}

async function handleIncomingFile(chatId: number, state: ChatState, fileId: string, kind: "photo" | "voice") {
  const target = state.targetFolderId;
  if (!target) {
    await sendMessage(chatId, "Tap /start first to begin a job or add a receipt.");
    return;
  }
  const { buffer, filePath } = await downloadTelegramFile(fileId);
  const mimeType = guessMimeType(filePath);
  const ext = filePath.split(".").pop() ?? (kind === "photo" ? "jpg" : "ogg");
  const filename = `${kind}-${Date.now()}.${ext}`;
  const driveFileId = await uploadFile(target, filename, mimeType, buffer);

  const count = (state.filesReceived ?? 0) + 1;
  await setState(chatId, {
    ...state,
    filesReceived: count,
    files: [
      ...(state.files ?? []),
      { kind, telegramFileId: fileId, driveFileId, filename, mimeType },
    ],
  });
  await sendMessage(chatId, `Saved ✅ (${count} file${count === 1 ? "" : "s"} so far). Send more or tap Done.`, [
    [{ text: "✅ Done", callback_data: "done" }],
  ]);
}

function money(n: number): string {
  return `$${n.toFixed(2)}`;
}

function firstNumber(patterns: RegExp[], text: string): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return Number(match[1]);
  }
  return null;
}

function buildPricedLines(rateCard: RateCardItem[], transcript: string, observations: PhotoObservation[]) {
  const lower = transcript.toLowerCase();
  const areaM2 = firstNumber([/(\d+(?:\.\d+)?)\s*(?:m2|sqm|sq\s*m|square\s*met(?:re|er)s?)/i], lower);
  const linealM = firstNumber([/(\d+(?:\.\d+)?)\s*(?:lm|lineal\s*m|linear\s*m|met(?:re|er)s?)/i], lower);
  const hours = firstNumber([/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i], lower);

  const needsConfirmation: string[] = [];
  const lines = rateCard.map((rate, index) => {
    let quantity: number | null = rate.defaultQty;
    if (rate.unit.toLowerCase() === "m2") quantity = areaM2;
    if (rate.unit.toLowerCase() === "lm") quantity = linealM;
    if (rate.unit.toLowerCase().includes("hour")) quantity = hours;
    if (quantity === null) needsConfirmation.push(`${rate.item} quantity (${rate.unit})`);

    return {
      lineId: `legacy-rate-${index + 1}`,
      item: rate.item,
      unit: rate.unit,
      quantity,
      rateExGst: rate.rateExGst,
      lineTotalExGst: null as number | null,
      notes: rate.notes,
    };
  });

  const confirmedInputs: PricingLineInput[] = lines
    .filter((line) => line.quantity !== null)
    .map((line) => {
      const unit = line.unit.toLowerCase();
      const unitCode = unit === "lm" ? "m" : unit === "allowance" ? "fixed" : unit.includes("hour") ? "hour" : unit;
      const itemType = unitCode === "hour" ? "labour" : unitCode === "fixed" ? "fee" : "material";
      return {
        lineId: line.lineId,
        itemCode: line.lineId.toUpperCase(),
        itemName: line.item,
        itemType,
        unitCode,
        quantity: String(line.quantity),
        pricingMode: "fixed_sell",
        unitCostCentsExGst: null,
        unitSellCentsExGst: audDollarsToCents(String(line.rateExGst)),
        wasteBasisPoints: 0,
        markupBasisPoints: null,
        gstApplicable: true,
        source: { kind: "legacy_rate_card", itemCode: line.item },
      };
    });

  if (confirmedInputs.length === 0) {
    return {
      lines,
      subtotalExGst: 0,
      gst: 0,
      totalIncGst: 0,
      subtotalExGstCents: 0,
      gstCents: 0,
      totalIncGstCents: 0,
      calculationVersion: PRICING_ENGINE_VERSION,
      inputHash: "not-calculated",
      calculation: null as PricingResult | null,
      needsConfirmation,
    };
  }

  const calculation = calculateQuote({
    businessId: "legacy-telegram-rate-card",
    currencyCode: "AUD",
    gstRegistered: true,
    gstRateBasisPoints: 1000,
    defaultMarkupBasisPoints: 3000,
    depositBasisPoints: 0,
    depositItemTypes: ["material"],
    lines: confirmedInputs,
  });
  const resultByLineId = new Map(calculation.lines.map((line) => [line.lineId, line]));
  for (const line of lines) {
    const result = resultByLineId.get(line.lineId);
    line.lineTotalExGst = result ? centsToAudNumber(result.lineSellCentsExGst) : null;
  }

  return {
    lines,
    subtotalExGst: centsToAudNumber(calculation.subtotalCentsExGst),
    gst: centsToAudNumber(calculation.gstCents),
    totalIncGst: centsToAudNumber(calculation.totalCentsIncGst),
    subtotalExGstCents: calculation.subtotalCentsExGst,
    gstCents: calculation.gstCents,
    totalIncGstCents: calculation.totalCentsIncGst,
    calculationVersion: calculation.calculationVersion,
    inputHash: calculation.inputHash,
    calculation,
    needsConfirmation,
  };
}

function buildSupabasePricedLines(
  context: QuotePricingContext,
  quantitiesByPriceBookItemId: Record<string, string>
) {
  const selectedItems = context.items.filter((item) => quantitiesByPriceBookItemId[item.itemId]);
  const lines = selectedItems.map((item, index) => {
    const quantity = quantitiesByPriceBookItemId[item.itemId];
    return {
      lineId: `price-book-${index + 1}`,
      item: item.itemName,
      unit: item.unitCode,
      quantity,
      rateExGst: centsToAudNumber(item.unitSellCentsExGst ?? item.unitCostCentsExGst),
      lineTotalExGst: null as number | null,
      notes: item.unitSellCentsExGst === null
        ? "Cost-plus from approved price-book cost"
        : item.description ?? "Approved price-book sell rate",
    };
  });

  const confirmedInputs: PricingLineInput[] = selectedItems.map((item, index) => ({
      lineId: lines[index].lineId,
      itemCode: item.itemCode,
      itemName: item.itemName,
      itemType: item.itemType,
      unitCode: item.unitCode,
      quantity: String(quantity),
      pricingMode: item.unitSellCentsExGst === null ? "cost_plus" as const : "fixed_sell" as const,
      unitCostCentsExGst: item.unitCostCentsExGst,
      unitSellCentsExGst: item.unitSellCentsExGst,
      wasteBasisPoints: item.wasteBasisPoints,
      markupBasisPoints: item.unitSellCentsExGst === null ? context.defaultMarkupBasisPoints : null,
      gstApplicable: item.gstApplicable,
      source: { kind: "price_book_item_version" as const, itemId: item.itemId, version: item.version },
  }));

  if (confirmedInputs.length === 0) {
    return {
      lines,
      subtotalExGst: 0,
      gst: 0,
      totalIncGst: 0,
      subtotalExGstCents: 0,
      gstCents: 0,
      totalIncGstCents: 0,
      calculationVersion: PRICING_ENGINE_VERSION,
      inputHash: "not-calculated",
      calculation: null as PricingResult | null,
      needsConfirmation: [],
    };
  }

  const calculation = calculateQuote({
    businessId: context.businessId,
    currencyCode: context.currencyCode,
    gstRegistered: context.gstRegistered,
    gstRateBasisPoints: context.gstRateBasisPoints,
    defaultMarkupBasisPoints: context.defaultMarkupBasisPoints,
    depositBasisPoints: context.depositBasisPoints,
    depositItemTypes: context.depositItemTypes,
    lines: confirmedInputs,
  });
  const resultByLineId = new Map(calculation.lines.map((line) => [line.lineId, line]));
  for (const line of lines) {
    const result = resultByLineId.get(line.lineId);
    line.lineTotalExGst = result ? centsToAudNumber(result.lineSellCentsExGst) : null;
  }

  return {
    lines,
    subtotalExGst: centsToAudNumber(calculation.subtotalCentsExGst),
    gst: centsToAudNumber(calculation.gstCents),
    totalIncGst: centsToAudNumber(calculation.totalCentsIncGst),
    subtotalExGstCents: calculation.subtotalCentsExGst,
    gstCents: calculation.gstCents,
    totalIncGstCents: calculation.totalCentsIncGst,
    calculationVersion: calculation.calculationVersion,
    inputHash: calculation.inputHash,
    calculation,
    needsConfirmation: [],
  };
}

function proposeSupabaseQuantities(context: QuotePricingContext, transcript: string): Record<string, string> {
  const lower = transcript.toLowerCase();
  const quantitiesByUnit: Record<string, number | null> = {
    m2: firstNumber([/(\d+(?:\.\d+)?)\s*(?:m2|sqm|sq\s*m|square\s*met(?:re|er)s?)/i], lower),
    m: firstNumber([/(\d+(?:\.\d+)?)\s*(?:lm|lineal\s*m|linear\s*m|met(?:re|er)s?)/i], lower),
    hour: firstNumber([/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i], lower),
    fixed: 1,
  };
  const proposed: Record<string, string> = {};
  for (const item of context.items) {
    const quantity = quantitiesByUnit[item.unitCode];
    if (quantity !== null && quantity !== undefined) proposed[item.itemId] = String(quantity);
  }
  return proposed;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function quoteDraftText(params: {
  clientName?: string;
  jobLabel?: string;
  transcript: string;
  observations: PhotoObservation[];
  customerMessage: string;
  assumptions: string[];
  internalNotes: string[];
  needsConfirmation: string[];
  subtotalExGst: number;
  gst: number;
  totalIncGst: number;
  subtotalExGstCents: number;
  gstCents: number;
  totalIncGstCents: number;
  calculationVersion: string;
  inputHash: string;
  quoteReference?: string;
}) {
  return [
    `Client: ${params.clientName ?? "Unknown"}`,
    `Job: ${params.jobLabel ?? "Untitled"}`,
    "",
    "CUSTOMER DRAFT",
    params.customerMessage,
    "",
    "TOTALS",
    `Subtotal ex GST: ${formatAudCents(params.subtotalExGstCents)}`,
    `GST: ${formatAudCents(params.gstCents)}`,
    `Total inc GST: ${formatAudCents(params.totalIncGstCents)}`,
    `Calculation version: ${params.calculationVersion}`,
    `Input hash: ${params.inputHash}`,
    ...(params.quoteReference ? [`Quote record: ${params.quoteReference}`] : []),
    "",
    "VOICE TRANSCRIPT",
    params.transcript || "No voice note supplied.",
    "",
    "PHOTO OBSERVATIONS",
    params.observations.map((o, i) => `${i + 1}. ${o.summary}`).join("\n") || "No photos supplied.",
    "",
    "ASSUMPTIONS",
    params.assumptions.join("\n") || "None.",
    "",
    "NEEDS CONFIRMATION",
    params.needsConfirmation.join("\n") || "None.",
    "",
    "INTERNAL NOTES",
    params.internalNotes.join("\n") || "None.",
  ].join("\n");
}

async function processJob(chatId: number, state: ChatState) {
  if (!state.jobFolderId) throw new Error("Missing job folder");
  const files = state.files ?? [];
  if (files.length === 0) {
    await clearState(chatId);
    await sendMessage(chatId, "No files were received, so I saved the empty job folder only.");
    await showMainMenu(chatId);
    return;
  }

  if (!hasOpenAiKey()) {
    await clearState(chatId);
    await sendMessage(chatId, "Files are saved, but OPENAI_API_KEY is not set yet so I couldn't draft the quote.");
    await showMainMenu(chatId);
    return;
  }

  await sendMessage(chatId, "Processing the job files now. I’ll transcribe voice, observe photos, then draft a contractor-review quote.");

  const quoteStore = quoteStoreConfigFromEnv((name) => Netlify.env.get(name));
  const pricingContext = quoteStore ? await loadQuotePricingContext(quoteStore) : null;
  let transcript = state.pendingQuote?.transcript ?? "";
  let observations = state.pendingQuote?.observations ?? [];

  if (!state.pendingQuote) {
    const transcripts: string[] = [];
    observations = [];
    for (const file of files) {
      const { buffer } = await downloadTelegramFile(file.telegramFileId);
      if (file.kind === "voice") transcripts.push(await transcribeVoice(buffer, file.filename, file.mimeType));
      if (file.kind === "photo") observations.push(await observePavingPhoto(buffer, file.mimeType));
    }
    transcript = transcripts.join("\n\n");
  }

  if (pricingContext && !state.pendingQuote) {
    const proposed = proposeSupabaseQuantities(pricingContext, transcript);
    const proposedLines = pricingContext.items.filter((item) => proposed[item.itemId]);
    if (proposedLines.length === 0) {
      await clearState(chatId);
      await sendMessage(
        chatId,
        "I couldn't find a contractor-stated quantity that matches an approved price-book unit. No pricing was calculated or stored."
      );
      await showMainMenu(chatId);
      return;
    }

    await setState(chatId, {
      ...state,
      step: "awaiting_pricing_confirmation",
      pendingQuote: {
        transcript,
        observations,
        quantitiesByPriceBookItemId: proposed,
      },
    });
    await sendMessage(
      chatId,
      [
        "<b>Confirm pricing inputs</b>",
        ...proposedLines.map((item) =>
          `${escapeHtml(item.itemName)}: ${escapeHtml(proposed[item.itemId])} ${escapeHtml(item.unitCode)}`
        ),
        "",
        "Use these quantities with the approved price book and business pricing settings?",
      ].join("\n"),
      [[
        { text: "Confirm & Calculate", callback_data: "quote:confirm" },
        { text: "Cancel", callback_data: "quote:cancel" },
      ]]
    );
    return;
  }

  const priced = pricingContext
    ? buildSupabasePricedLines(pricingContext, state.pendingQuote?.quantitiesByPriceBookItemId ?? {})
    : buildPricedLines(await getRateCard(), transcript, observations);
  const observationQuestions = observations.flatMap((o) => o.needsConfirmation ?? []);
  const allNeedsConfirmation = [...new Set([...priced.needsConfirmation, ...observationQuestions])];
  const quote = await draftQuote({
    clientName: state.clientName,
    jobLabel: state.jobLabel,
    transcript,
    observations,
    pricedLines: priced.lines,
    subtotalExGst: priced.subtotalExGst,
    gst: priced.gst,
    totalIncGst: priced.totalIncGst,
    needsConfirmation: allNeedsConfirmation,
  });
  const finalConfirmationItems = [...new Set([...allNeedsConfirmation, ...quote.needsConfirmation])];

  let quoteReference: string | undefined;
  if (quoteStore && pricingContext && priced.calculation) {
    if (!state.clientFolderId) throw new Error("Missing client folder");
    const validUntil = new Date();
    validUntil.setUTCDate(validUntil.getUTCDate() + pricingContext.defaultQuoteValidDays);
    const persisted = await persistQuoteDraft(quoteStore, {
      customer: {
        displayName: state.clientName ?? "Unknown customer",
        externalSource: "telegram_google_drive",
        externalId: state.clientFolderId,
      },
      job: {
        label: state.jobLabel ?? "Untitled job",
        description: transcript || null,
        externalSource: "telegram_google_drive",
        externalId: state.jobFolderId,
      },
      calculation: priced.calculation,
      document: {
        customerMessage: quote.customerMessage,
        assumptions: quote.assumptions,
        internalNotes: quote.internalNotes,
        confirmationItems: finalConfirmationItems,
        paymentTerms: pricingContext.paymentTerms,
        validUntil: validUntil.toISOString().slice(0, 10),
      },
    });
    quoteReference = `${pricingContext.quoteNumberPrefix}${persisted.quoteNumber} v${persisted.versionNumber}`;
  }

  const rows = priced.lines.map((line) => [
    new Date().toISOString(),
    state.clientName ?? "",
    state.jobLabel ?? "",
    state.jobFolderId ?? "",
    line.item,
    line.unit,
    line.quantity ?? "",
    line.rateExGst,
    line.lineTotalExGst ?? "",
    priced.subtotalExGst,
    priced.gst,
    priced.totalIncGst,
    allNeedsConfirmation.join("; "),
  ]);
  await appendQuoteDraftRows(rows);

  const text = quoteDraftText({
    clientName: state.clientName,
    jobLabel: state.jobLabel,
    transcript,
    observations,
    customerMessage: quote.customerMessage,
    assumptions: quote.assumptions,
    internalNotes: quote.internalNotes,
    needsConfirmation: finalConfirmationItems,
    subtotalExGst: priced.subtotalExGst,
    gst: priced.gst,
    totalIncGst: priced.totalIncGst,
    subtotalExGstCents: priced.subtotalExGstCents,
    gstCents: priced.gstCents,
    totalIncGstCents: priced.totalIncGstCents,
    calculationVersion: priced.calculationVersion,
    inputHash: priced.inputHash,
    quoteReference,
  });
  await uploadTextFile(state.jobFolderId, `quote-draft-${Date.now()}.txt`, text);
  await clearState(chatId);

  await sendMessage(
    chatId,
    [
      "<b>Draft quote ready for review</b>",
      `Subtotal ex GST: ${formatAudCents(priced.subtotalExGstCents)}`,
      `GST: ${formatAudCents(priced.gstCents)}`,
      `Total inc GST: ${formatAudCents(priced.totalIncGstCents)}`,
      ...(quoteReference ? [`Stored as ${quoteReference}`] : []),
      "",
      quote.customerMessage.slice(0, 2500),
      "",
      allNeedsConfirmation.length
        ? `<b>Confirm before sending:</b>\n${allNeedsConfirmation.slice(0, 8).join("\n")}`
        : "No missing quantities detected, but contractor approval is still required.",
    ].join("\n")
  );
  await showMainMenu(chatId);
}

async function processReceipt(chatId: number, state: ChatState) {
  const files = (state.files ?? []).filter((f) => f.kind === "photo");
  if (files.length === 0) {
    await clearState(chatId);
    await sendMessage(chatId, "No receipt photo was received.");
    await showMainMenu(chatId);
    return;
  }

  if (!hasOpenAiKey()) {
    await clearState(chatId);
    await sendMessage(chatId, "Receipt photo saved, but OPENAI_API_KEY is not set yet so I couldn't run OCR.");
    await showMainMenu(chatId);
    return;
  }

  await sendMessage(chatId, "Reading the receipt photo now and adding a bookkeeping row.");
  const rows: unknown[][] = [];
  const summaries: string[] = [];
  for (const file of files) {
    const { buffer } = await downloadTelegramFile(file.telegramFileId);
    const ocr = await extractReceipt(buffer, file.mimeType);
    rows.push([
      new Date().toISOString(),
      state.clientName ?? "",
      state.jobLabel ?? "",
      state.targetFolderId ?? "",
      file.driveFileId,
      ocr.vendor ?? "",
      ocr.date ?? "",
      ocr.totalIncGst ?? "",
      ocr.gst ?? "",
      ocr.category ?? "",
      ocr.confidence,
      (ocr.notes ?? []).join("; "),
    ]);
    summaries.push(
      `${ocr.vendor ?? "Unknown vendor"} | ${ocr.date ?? "No date"} | ${
        ocr.totalIncGst === null ? "No total" : money(ocr.totalIncGst)
      } | ${ocr.confidence}`
    );
  }
  await appendReceiptRows(rows);
  await clearState(chatId);
  await sendMessage(chatId, `<b>Receipt OCR complete</b>\n${summaries.join("\n")}`);
  await showMainMenu(chatId);
}

async function finishCollection(chatId: number) {
  const state = await getState(chatId);
  if (state.step === "collecting_job") return processJob(chatId, state);
  if (state.step === "collecting_receipt") return processReceipt(chatId, state);

  const count = state.filesReceived ?? 0;
  await clearState(chatId);
  await sendMessage(chatId, `All set — ${count} file${count === 1 ? "" : "s"} saved to Drive.`);
  await showMainMenu(chatId);
}

async function handleUpdate(update: any) {

  // --- Callback button presses ---
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message.chat.id;
    await answerCallbackQuery(cq.id);
    if (!isAllowed(chatId)) return new Response("ok");

    const data: string = cq.data;

    if (data === "menu:job") {
      await showClientPicker(chatId, "job");
    } else if (data === "menu:receipt") {
      await showClientPicker(chatId, "receipt");
    } else if (data.startsWith("newclient:")) {
      const flow = data.split(":")[1] as "job" | "receipt";
      await setState(chatId, { step: "awaiting_new_client_name", flow });
      await sendMessage(chatId, "What's the new client's name?");
    } else if (data.startsWith("c:")) {
      const [, folderId, flow] = data.split(":");
      if (flow === "job") {
        const client = (await getClients()).find((c) => c.folderId === folderId);
        await startJobLabelStep(chatId, folderId, client?.name);
      } else {
        const client = (await getClients()).find((c) => c.folderId === folderId);
        await setState(chatId, { ...(await getState(chatId)), clientName: client?.name, clientFolderId: folderId });
        await showJobFolderPicker(chatId, folderId);
      }
    } else if (data.startsWith("jf:")) {
      const jobFolderId = data.split(":")[1];
      const receiptsFolderId = await ensureReceiptsSubfolder(jobFolderId);
      const current = await getState(chatId);
      await setState(chatId, { ...current, jobFolderId, targetFolderId: receiptsFolderId });
      await beginCollectingReceipt(chatId, receiptsFolderId);
    } else if (data === "general:receipt") {
      const folderId = await getOrCreateMonthlyExpenseFolder();
      await beginCollectingReceipt(chatId, folderId);
    } else if (data === "done") {
      await finishCollection(chatId);
    } else if (data === "quote:confirm") {
      const current = await getState(chatId);
      if (current.step !== "awaiting_pricing_confirmation" || !current.pendingQuote) {
        await sendMessage(chatId, "That quote confirmation has expired. Start the quote again.");
      } else {
        await processJob(chatId, current);
      }
    } else if (data === "quote:cancel") {
      await clearState(chatId);
      await sendMessage(chatId, "Quote calculation cancelled. Nothing was priced or stored.");
      await showMainMenu(chatId);
    }
    return new Response("ok");
  }

  // --- Regular messages ---
  const message = update.message;
  if (!message) return new Response("ok");
  const chatId = message.chat.id;
  if (!isAllowed(chatId)) {
    if (message.text?.startsWith("/start")) {
      await sendMessage(
        chatId,
        `This bot is locked to another Telegram chat. Your chat ID is ${chatId}. Update TELEGRAM_ALLOWED_CHAT_ID in Netlify if this is the correct account.`
      );
    }
    return new Response("ok");
  }

  if (message.text?.startsWith("/start")) {
    try {
      await clearState(chatId);
    } catch (error) {
      console.error("Failed to clear state during /start", error);
    }
    await showMainMenu(chatId);
    return new Response("ok");
  }

  let state: ChatState;
  try {
    state = await getState(chatId);
  } catch (error) {
    console.error("Failed to read chat state", error);
    state = { step: "idle" };
  }

  if (state.step === "awaiting_new_client_name" && message.text) {
    const name = message.text.trim();
    const clientsRoot = Netlify.env.get("GOOGLE_DRIVE_CLIENTS_ROOT_ID")!;
    const folderId = await createFolder(name, clientsRoot);
    await addClientRow(name, folderId);
    if (state.flow === "job") {
      await startJobLabelStep(chatId, folderId, name);
    } else {
      await clearState(chatId);
      await sendMessage(
        chatId,
        `Added ${name} as a new client. They don't have any jobs yet — start a New Job Quote first before adding a receipt for them.`
      );
      await showMainMenu(chatId);
    }
    return new Response("ok");
  }

  if (state.step === "awaiting_job_label" && message.text) {
    const label = message.text.trim();
    const dateStr = new Date().toISOString().slice(0, 10);
    const jobFolderId = await createFolder(`${dateStr} - ${label}`, state.clientFolderId!);
    await ensureReceiptsSubfolder(jobFolderId);
    await setState(chatId, {
      step: "collecting_job",
      flow: "job",
      clientName: state.clientName,
      clientFolderId: state.clientFolderId,
      jobLabel: label,
      jobFolderId,
      targetFolderId: jobFolderId,
      filesReceived: 0,
      files: [],
    });
    await sendMessage(
      chatId,
      "Job folder created. Send photos and/or a voice note describing the job. Tap Done when finished.",
      [[{ text: "✅ Done", callback_data: "done" }]]
    );
    return new Response("ok");
  }

  if ((state.step === "collecting_job" || state.step === "collecting_receipt") && (message.photo || message.voice)) {
    if (message.photo) {
      const largest = message.photo[message.photo.length - 1];
      await handleIncomingFile(chatId, state, largest.file_id, "photo");
    } else {
      await handleIncomingFile(chatId, state, message.voice.file_id, "voice");
    }
    return new Response("ok");
  }

  // Fallback
  await showMainMenu(chatId);
  return new Response("ok");
}

export default async (req: Request, _context: Context) => {
  let update: any;
  try {
    update = await req.json();
    return await handleUpdate(update);
  } catch (error) {
    console.error("telegram-webhook failed", error);
    const chatId = update?.message?.chat?.id ?? update?.callback_query?.message?.chat?.id;
    if (chatId) {
      try {
        await sendMessage(chatId, "The bot received your message, but the live setup hit an error. Check Netlify function logs for the exact cause.");
      } catch (sendError) {
        console.error("Failed to send fallback error message", sendError);
      }
    }
    return new Response("ok");
  }
};

export const config: Config = {
  path: "/telegram-webhook",
};
