type ImportMetaWithEnv = ImportMeta & {
  env?: Record<string, string | undefined>;
};

function cleanFunctionName(value: string): string {
  const clean = value.trim().replace(/^\/+|\/+$/g, "");
  if (!/^[a-z0-9-]+$/i.test(clean)) throw new Error("API function name is invalid");
  return clean;
}

export function quickQuoteApiUrl(functionName: string, configuredBase?: string): string {
  const cleanName = cleanFunctionName(functionName);
  const envBase = ((import.meta as ImportMetaWithEnv).env?.VITE_QUICKQUOTE_API_BASE_URL ?? "").trim();
  const base = (configuredBase ?? envBase).trim().replace(/\/+$/, "");
  return base ? `${base}/${cleanName}` : `/api/${cleanName}`;
}
