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

export async function uploadTextFile(parentId: string, filename: string, text: string) {
  return uploadFile(parentId, filename, "text/plain", new TextEncoder().encode(text).buffer);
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

type SheetHeader = { title: string; headers: string[] };

const RATE_CARD: SheetHeader = {
  title: "RateCard",
  headers: ["Item", "Unit", "RateExGst", "DefaultQty", "Notes", "Active"],
};

const QUOTE_DRAFTS: SheetHeader = {
  title: "QuoteDrafts",
  headers: [
    "CreatedAt",
    "Client",
    "JobLabel",
    "JobFolderId",
    "Item",
    "Unit",
    "Quantity",
    "RateExGst",
    "LineTotalExGst",
    "SubtotalExGst",
    "GST",
    "TotalIncGst",
    "NeedsConfirmation",
  ],
};

const RECEIPT_OCR: SheetHeader = {
  title: "ReceiptOCR",
  headers: [
    "CreatedAt",
    "Client",
    "JobLabel",
    "FolderId",
    "FileId",
    "Vendor",
    "Date",
    "TotalIncGst",
    "GST",
    "Category",
    "Confidence",
    "Notes",
  ],
};

const STARTER_RATE_CARD = [
  ["Labour - paving crew", "hour", 95, "", "Per worker hour; contractor confirms crew count", "TRUE"],
  ["Supply and lay standard paving", "m2", 95, "", "Starter WA benchmark only; replace with approved workbook rate", "TRUE"],
  ["Lift and relay existing pavers", "m2", 70, "", "Assumes reusable pavers and normal access", "TRUE"],
  ["Road base supply and compact", "m2", 28, "", "Typical residential prep allowance", "TRUE"],
  ["Bedding sand supply and screed", "m2", 18, "", "Typical residential bedding allowance", "TRUE"],
  ["Cutting and edge detail", "lm", 16, "", "Boundary/cut allowance", "TRUE"],
  ["Waste removal", "allowance", 180, 1, "Starter disposal allowance", "TRUE"],
];

async function ensureSheet({ title, headers }: SheetHeader) {
  const spreadsheetId = env("GOOGLE_SHEET_ID");
  const meta = await sheets().spreadsheets.get({ spreadsheetId, fields: "sheets.properties.title" });
  const exists = (meta.data.sheets ?? []).some((s) => s.properties?.title === title);
  if (!exists) {
    await sheets().spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title } } }] },
    });
  }

  const headerRange = `${title}!A1:${String.fromCharCode(64 + headers.length)}1`;
  const current = await sheets().spreadsheets.values.get({ spreadsheetId, range: headerRange });
  if (!current.data.values || current.data.values.length === 0) {
    await sheets().spreadsheets.values.update({
      spreadsheetId,
      range: headerRange,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [headers] },
    });
  }
}

export type RateCardItem = {
  item: string;
  unit: string;
  rateExGst: number;
  defaultQty: number | null;
  notes: string;
};

export async function getRateCard(): Promise<RateCardItem[]> {
  await ensureSheet(RATE_CARD);
  const spreadsheetId = env("GOOGLE_SHEET_ID");
  const existing = await sheets().spreadsheets.values.get({
    spreadsheetId,
    range: "RateCard!A2:F",
  });

  if ((existing.data.values ?? []).length === 0) {
    await sheets().spreadsheets.values.append({
      spreadsheetId,
      range: "RateCard!A:F",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: STARTER_RATE_CARD },
    });
    return STARTER_RATE_CARD.map((r) => ({
      item: String(r[0]),
      unit: String(r[1]),
      rateExGst: Number(r[2]),
      defaultQty: r[3] === "" ? null : Number(r[3]),
      notes: String(r[4]),
    }));
  }

  return (existing.data.values ?? [])
    .filter((r) => String(r[5] ?? "TRUE").toUpperCase() !== "FALSE")
    .map((r) => ({
      item: String(r[0] ?? ""),
      unit: String(r[1] ?? ""),
      rateExGst: Number(r[2] ?? 0),
      defaultQty: r[3] === undefined || r[3] === "" ? null : Number(r[3]),
      notes: String(r[4] ?? ""),
    }))
    .filter((r) => r.item && r.unit && Number.isFinite(r.rateExGst));
}

export async function appendQuoteDraftRows(rows: unknown[][]) {
  await ensureSheet(QUOTE_DRAFTS);
  if (rows.length === 0) return;
  await sheets().spreadsheets.values.append({
    spreadsheetId: env("GOOGLE_SHEET_ID"),
    range: "QuoteDrafts!A:M",
    valueInputOption: "USER_ENTERED",
    requestBody: { values: rows },
  });
}

export async function appendReceiptRows(rows: unknown[][]) {
  await ensureSheet(RECEIPT_OCR);
  if (rows.length === 0) return;
  await sheets().spreadsheets.values.append({
    spreadsheetId: env("GOOGLE_SHEET_ID"),
    range: "ReceiptOCR!A:L",
    valueInputOption: "USER_ENTERED",
    requestBody: { values: rows },
  });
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
