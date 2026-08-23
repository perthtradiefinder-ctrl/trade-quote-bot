import { getStore } from "@netlify/blobs";
import type { PhotoObservation } from "./ai.ts";

// What the bot is waiting for next, per Telegram chat.
export type FlowKind = "job" | "receipt";

export type UploadedFile = {
  kind: "photo" | "voice";
  telegramFileId: string;
  driveFileId: string;
  filename: string;
  mimeType: string;
};

export type PendingQuoteConfirmation = {
  transcript: string;
  observations: PhotoObservation[];
  quantitiesByPriceBookItemId: Record<string, string>;
};

export type ChatState = {
  step:
    | "idle"
    | "awaiting_client_choice"
    | "awaiting_new_client_name"
    | "awaiting_job_label"
    | "awaiting_receipt_job_choice"
    | "collecting_job"
    | "collecting_receipt"
    | "awaiting_pricing_confirmation";
  flow?: FlowKind;
  clientName?: string;
  clientFolderId?: string;
  jobLabel?: string;
  targetFolderId?: string; // where incoming photos/voice notes get uploaded right now
  jobFolderId?: string;
  filesReceived?: number;
  files?: UploadedFile[];
  pendingQuote?: PendingQuoteConfirmation;
};

function store() {
  return getStore("bot-state");
}

export async function getState(chatId: number | string): Promise<ChatState> {
  const s = await store().get(String(chatId), { type: "json" });
  return (s as ChatState) ?? { step: "idle" };
}

export async function setState(chatId: number | string, state: ChatState) {
  await store().setJSON(String(chatId), state);
}

export async function clearState(chatId: number | string) {
  await store().setJSON(String(chatId), { step: "idle" } as ChatState);
}
