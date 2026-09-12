import type { QuotePresentation } from "../../lib/types";

export const DEFAULT_QUOTE_PRESENTATION: QuotePresentation = {
  includeHeroImage: true,
  includeBeforePhoto: false,
  includeProjectDetails: true,
  includeSelectedProducts: true,
  includeScope: true,
  includeInclusions: true,
  includeExclusions: true,
  includeQuoteSummary: true,
  includeTerms: true,
  includeCustomNotes: false,
  showSubtotalExGst: true,
  showGst: true,
  showDepositAndBalance: true,
  customNotes: "",
};

const BOOLEAN_KEYS = [
  "includeHeroImage",
  "includeBeforePhoto",
  "includeProjectDetails",
  "includeSelectedProducts",
  "includeScope",
  "includeInclusions",
  "includeExclusions",
  "includeQuoteSummary",
  "includeTerms",
  "includeCustomNotes",
  "showSubtotalExGst",
  "showGst",
  "showDepositAndBalance",
] as const;

export type QuoteBuilderDraft = {
  presentation: QuotePresentation;
  makeoverId: string | null;
};

function uuid(value: unknown): string | null {
  const clean = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clean) ? clean : null;
}

export function normalizeQuotePresentation(value: unknown): QuotePresentation {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const next: QuotePresentation = { ...DEFAULT_QUOTE_PRESENTATION };
  for (const key of BOOLEAN_KEYS) {
    if (typeof source[key] === "boolean") next[key] = source[key] as never;
  }
  if (typeof source.customNotes === "string") next.customNotes = source.customNotes.trim().slice(0, 2000);
  if (!next.includeCustomNotes) next.customNotes = "";
  return next;
}

export function quoteBuilderStorageKey(jobId: string): string {
  const clean = uuid(jobId);
  if (!clean) throw new Error("Job id is invalid");
  return `makquote:quote-builder:${clean}`;
}

export function normalizeQuoteBuilderDraft(value: unknown): QuoteBuilderDraft {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    presentation: normalizeQuotePresentation(source.presentation),
    makeoverId: uuid(source.makeoverId),
  };
}

export function readQuoteBuilderDraft(jobId: string): QuoteBuilderDraft {
  const fallback = { presentation: { ...DEFAULT_QUOTE_PRESENTATION }, makeoverId: null };
  if (typeof sessionStorage === "undefined") return fallback;
  try {
    const raw = sessionStorage.getItem(quoteBuilderStorageKey(jobId));
    return raw ? normalizeQuoteBuilderDraft(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
}

export function writeQuoteBuilderDraft(jobId: string, draft: QuoteBuilderDraft): QuoteBuilderDraft {
  const normalized = normalizeQuoteBuilderDraft(draft);
  if (typeof sessionStorage !== "undefined") sessionStorage.setItem(quoteBuilderStorageKey(jobId), JSON.stringify(normalized));
  return normalized;
}
