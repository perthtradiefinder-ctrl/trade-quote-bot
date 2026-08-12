const TG_API = "https://api.telegram.org/bot";
const TG_FILE_API = "https://api.telegram.org/file/bot";

function token(): string {
  const t = Netlify.env.get("TELEGRAM_BOT_TOKEN");
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  return t;
}

export type InlineButton = { text: string; callback_data: string };

export async function sendMessage(
  chatId: number | string,
  text: string,
  buttons?: InlineButton[][]
) {
  const body: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
  };
  if (buttons) body.reply_markup = { inline_keyboard: buttons };

  const res = await fetch(`${TG_API}${token()}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error("sendMessage failed", await res.text());
  }
  return res.json();
}

export async function answerCallbackQuery(callbackQueryId: string, text?: string) {
  await fetch(`${TG_API}${token()}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  });
}

// Resolves a Telegram file_id to its raw bytes + a best-guess filename/mimeType.
export async function downloadTelegramFile(
  fileId: string
): Promise<{ buffer: ArrayBuffer; filePath: string }> {
  const infoRes = await fetch(`${TG_API}${token()}/getFile?file_id=${fileId}`);
  const info = await infoRes.json();
  const filePath: string = info.result.file_path;
  const fileRes = await fetch(`${TG_FILE_API}${token()}/${filePath}`);
  const buffer = await fileRes.arrayBuffer();
  return { buffer, filePath };
}

export function guessMimeType(filePath: string): string {
  if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) return "image/jpeg";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".oga") || filePath.endsWith(".ogg")) return "audio/ogg";
  if (filePath.endsWith(".mp3")) return "audio/mpeg";
  return "application/octet-stream";
}
