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
  getClients,
  addClientRow,
  getOrCreateMonthlyExpenseFolder,
  ensureReceiptsSubfolder,
} from "../../lib/google.ts";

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

async function startJobLabelStep(chatId: number, clientFolderId: string) {
  await setState(chatId, {
    step: "awaiting_job_label",
    flow: "job",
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
  await setState(chatId, { step: "collecting_receipt", flow: "receipt", targetFolderId, filesReceived: 0 });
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
  await uploadFile(target, filename, mimeType, buffer);

  const count = (state.filesReceived ?? 0) + 1;
  await setState(chatId, { ...state, filesReceived: count });
  await sendMessage(chatId, `Saved ✅ (${count} file${count === 1 ? "" : "s"} so far). Send more or tap Done.`, [
    [{ text: "✅ Done", callback_data: "done" }],
  ]);
}

export default async (req: Request, _context: Context) => {
  const update = await req.json();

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
        await startJobLabelStep(chatId, folderId);
      } else {
        await showJobFolderPicker(chatId, folderId);
      }
    } else if (data.startsWith("jf:")) {
      const jobFolderId = data.split(":")[1];
      const receiptsFolderId = await ensureReceiptsSubfolder(jobFolderId);
      await beginCollectingReceipt(chatId, receiptsFolderId);
    } else if (data === "general:receipt") {
      const folderId = await getOrCreateMonthlyExpenseFolder();
      await beginCollectingReceipt(chatId, folderId);
    } else if (data === "done") {
      const state = await getState(chatId);
      const count = state.filesReceived ?? 0;
      await clearState(chatId);
      await sendMessage(chatId, `All set — ${count} file${count === 1 ? "" : "s"} saved to Drive.`);
      await showMainMenu(chatId);
    }
    return new Response("ok");
  }

  // --- Regular messages ---
  const message = update.message;
  if (!message) return new Response("ok");
  const chatId = message.chat.id;
  if (!isAllowed(chatId)) return new Response("ok");

  const state = await getState(chatId);

  if (message.text === "/start") {
    await clearState(chatId);
    await showMainMenu(chatId);
    return new Response("ok");
  }

  if (state.step === "awaiting_new_client_name" && message.text) {
    const name = message.text.trim();
    const clientsRoot = Netlify.env.get("GOOGLE_DRIVE_CLIENTS_ROOT_ID")!;
    const folderId = await createFolder(name, clientsRoot);
    await addClientRow(name, folderId);
    if (state.flow === "job") {
      await startJobLabelStep(chatId, folderId);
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
      clientFolderId: state.clientFolderId,
      jobFolderId,
      targetFolderId: jobFolderId,
      filesReceived: 0,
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
};

export const config: Config = {
  path: "/telegram-webhook",
};
