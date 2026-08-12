import { google } from "googleapis";

function env(name: string): string {
  const v = Netlify.env.get(name);
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

function auth() {
  return new google.auth.JWT({
    email: env("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    // Netlify env vars can't hold real newlines cleanly, so the key is stored
    // with literal "\n" and un-escaped here.
    key: env("GOOGLE_SERVICE_ACCOUNT_KEY").replace(/\\n/g, "\n"),
    scopes: [
      "https://www.googleapis.com/auth/drive",
      "https://www.googleapis.com/auth/spreadsheets",
    ],
  });
}

function drive() {
  return google.drive({ version: "v3", auth: auth() });
}

function sheets() {
  return google.sheets({ version: "v4", auth: auth() });
}

export async function createFolder(name: string, parentId: string): Promise<string> {
  const res = await drive().files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    },
    fields: "id",
  });
  return res.data.id!;
}

// Most recent job folders inside a client folder, newest first.
export async function listChildFolders(parentId: string, limit = 5) {
  const res = await drive().files.list({
    q: `'${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    orderBy: "createdTime desc",
    pageSize: limit,
    fields: "files(id,name)",
  });
  return res.data.files ?? [];
}

export async function findFolderByName(parentId: string, name: string) {
  const res = await drive().files.list({
    q: `'${parentId}' in parents and name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id,name)",
    pageSize: 1,
  });
  return res.data.files?.[0]?.id ?? null;
}

export async function uploadFile(
  parentId: string,
  filename: string,
  mimeType: string,
  buffer: ArrayBuffer
) {
  const res = await drive().files.create({
    requestBody: { name: filename, parents: [parentId] },
    media: { mimeType, body: Buffer.from(buffer) },
    fields: "id",
  });
  return res.data.id!;
}

const CLIENTS_RANGE = "Clients!A2:B";

export async function getClients(): Promise<{ name: string; folderId: string }[]> {
  const res = await sheets().spreadsheets.values.get({
    spreadsheetId: env("GOOGLE_SHEET_ID"),
    range: CLIENTS_RANGE,
  });
  const rows = res.data.values ?? [];
  return rows
    .filter((r) => r[0] && r[1])
    .map((r) => ({ name: r[0] as string, folderId: r[1] as string }));
}

export async function addClientRow(name: string, folderId: string) {
  await ensureClientsHeader();
  await sheets().spreadsheets.values.append({
    spreadsheetId: env("GOOGLE_SHEET_ID"),
    range: "Clients!A:C",
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[name, folderId, new Date().toISOString()]] },
  });
}

async function ensureClientsHeader() {
  const res = await sheets().spreadsheets.values.get({
    spreadsheetId: env("GOOGLE_SHEET_ID"),
    range: "Clients!A1:C1",
  });
  if (!res.data.values || res.data.values.length === 0) {
    await sheets().spreadsheets.values.update({
      spreadsheetId: env("GOOGLE_SHEET_ID"),
      range: "Clients!A1:C1",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Name", "FolderId", "CreatedAt"]] },
    });
  }
}

export async function getOrCreateMonthlyExpenseFolder(): Promise<string> {
  const rootId = env("GOOGLE_DRIVE_EXPENSES_ROOT_ID");
  const label = new Date().toISOString().slice(0, 7); // "2026-08"
  const existing = await findFolderByName(rootId, label);
  if (existing) return existing;
  return createFolder(label, rootId);
}

export async function ensureReceiptsSubfolder(jobFolderId: string): Promise<string> {
  const existing = await findFolderByName(jobFolderId, "Receipts");
  if (existing) return existing;
  return createFolder("Receipts", jobFolderId);
}
