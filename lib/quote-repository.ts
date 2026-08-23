import type { PricingResult } from "./pricing.ts";

export type QuoteStoreConfig = {
  url: string;
  serviceRoleKey: string;
  businessId: string;
};

export type QuotePricingCatalogItem = {
  itemId: string;
  version: number;
  itemCode: string;
  itemName: string;
  description: string | null;
  itemType: string;
  unitCode: string;
  unitCostCentsExGst: number;
  unitSellCentsExGst: number | null;
  gstApplicable: boolean;
  wasteBasisPoints: number;
};

export type QuotePricingContext = {
  businessId: string;
  currencyCode: "AUD";
  gstRegistered: boolean;
  gstRateBasisPoints: number;
  defaultMarkupBasisPoints: number;
  depositBasisPoints: number;
  depositItemTypes: string[];
  quoteNumberPrefix: string;
  defaultQuoteValidDays: number;
  paymentTerms: string | null;
  items: QuotePricingCatalogItem[];
};

export type QuoteExternalSource = "manual" | "import" | "telegram_google_drive";

export type PersistQuoteDraftInput = {
  customer: {
    displayName: string;
    email?: string | null;
    phone?: string | null;
    externalSource: QuoteExternalSource;
    externalId: string;
  };
  job: {
    label: string;
    description?: string | null;
    externalSource: QuoteExternalSource;
    externalId: string;
  };
  calculation: PricingResult;
  document: {
    customerMessage: string;
    assumptions: string[];
    internalNotes: string[];
    confirmationItems: string[];
    paymentTerms?: string | null;
    validUntil?: string | null;
  };
};

export type PersistedQuoteDraft = {
  customerId: string;
  jobId: string;
  quoteId: string;
  quoteNumber: number;
  versionId: string;
  versionNumber: number;
  pricingSnapshotId: string;
};

type FetchLike = typeof fetch;
type EnvReader = (name: string) => string | undefined;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function quoteStoreConfigFromEnv(read: EnvReader): QuoteStoreConfig | null {
  const url = read("SUPABASE_URL")?.trim().replace(/\/+$/, "");
  const serviceRoleKey = read("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const businessId = read("SUPABASE_BUSINESS_ID")?.trim();

  if (!url && !serviceRoleKey && !businessId) return null;
  if (!url || !serviceRoleKey || !businessId) {
    throw new Error(
      "SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_BUSINESS_ID must be configured together"
    );
  }
  if (!/^https:\/\//i.test(url)) throw new Error("SUPABASE_URL must use HTTPS");
  if (!UUID_PATTERN.test(businessId)) throw new Error("SUPABASE_BUSINESS_ID must be a UUID");

  return { url, serviceRoleKey, businessId };
}

async function callRpc<T>(
  config: QuoteStoreConfig,
  functionName: string,
  payload: Record<string, unknown>,
  fetcher: FetchLike
): Promise<T> {
  const response = await fetcher(`${config.url}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = (await response.text()).slice(0, 1000);
    throw new Error(`Supabase RPC ${functionName} failed (${response.status}): ${body}`);
  }

  return await response.json() as T;
}

export async function loadQuotePricingContext(
  config: QuoteStoreConfig,
  fetcher: FetchLike = fetch
): Promise<QuotePricingContext> {
  const context = await callRpc<QuotePricingContext>(
    config,
    "get_business_quote_context",
    { p_business_id: config.businessId },
    fetcher
  );

  if (context.businessId !== config.businessId || context.currencyCode !== "AUD") {
    throw new Error("Supabase returned pricing context for an unexpected business or currency");
  }
  if (!Array.isArray(context.items)) throw new Error("Supabase pricing context is missing items");
  return context;
}

export async function persistQuoteDraft(
  config: QuoteStoreConfig,
  input: PersistQuoteDraftInput,
  fetcher: FetchLike = fetch
): Promise<PersistedQuoteDraft> {
  if (input.calculation.inputSnapshot.businessId !== config.businessId) {
    throw new Error("Pricing calculation business does not match the quote store business");
  }

  return callRpc<PersistedQuoteDraft>(
    config,
    "persist_quote_draft",
    {
      p_business_id: config.businessId,
      p_customer: input.customer,
      p_job: input.job,
      p_calculation: input.calculation,
      p_document: input.document,
    },
    fetcher
  );
}
