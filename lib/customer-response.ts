export type PublicCustomerQuoteBundle = {
  schemaVersion: 1;
  business: {
    displayName: string;
    legalName?: string | null;
    abn?: string | null;
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    addressLine1?: string | null;
    addressLine2?: string | null;
    suburb?: string | null;
    state?: string | null;
    postcode?: string | null;
    website?: string | null;
    gstRegistered?: boolean;
    currencyCode?: string | null;
  };
  customer: { displayName: string; email?: string | null; phone?: string | null };
  job: {
    label: string;
    description?: string | null;
    addressLine1?: string | null;
    suburb?: string | null;
    state?: string | null;
    postcode?: string | null;
  };
  quote: {
    quoteNumber: number | string;
    status: string;
    versionId: string;
    versionNumber: number;
    createdAt: string;
  };
  document: {
    customerMessage: string;
    assumptions: string[];
    exclusions: string[];
    paymentTerms?: string | null;
    validUntil?: string | null;
  };
  calculation: {
    subtotalCentsExGst: number;
    gstCents: number;
    totalCentsIncGst: number;
    depositCentsIncGst: number;
  };
  lines: Array<{
    itemName: string;
    itemType: string;
    lineTotalCentsIncGst: number;
  }>;
  presentation?: {
    includeHeroImage?: boolean;
    includeBeforePhoto?: boolean;
    includeProjectDetails?: boolean;
    includeSelectedProducts?: boolean;
    includeScope?: boolean;
    includeInclusions?: boolean;
    includeExclusions?: boolean;
    includeQuoteSummary?: boolean;
    includeTerms?: boolean;
    includeCustomNotes?: boolean;
    showSubtotalExGst?: boolean;
    showGst?: boolean;
    showDepositAndBalance?: boolean;
    customNotes?: string;
  } | null;
  branding?: {
    displayName?: string | null;
    legalName?: string | null;
    abn?: string | null;
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    website?: string | null;
    primaryColor?: string | null;
    accentColor?: string | null;
    tagline?: string | null;
    hasLogo?: boolean;
  } | null;
  visual?: {
    makeoverId?: string;
    visualSpec?: Record<string, unknown>;
    disclaimer?: string;
    hasBeforePhoto?: boolean;
    hasConceptImage?: boolean;
  } | null;
};

export type PublicCustomerResponse = {
  responseId: string;
  responseType: "accept" | "decline" | "question";
  question: string | null;
  recordedAt: string;
};

export type PublicCustomerResponseView = {
  bundle: PublicCustomerQuoteBundle;
  recipientName: string;
  recipientEmail: string;
  expiresAt: string;
  firstViewed: boolean;
  responses: PublicCustomerResponse[];
};

const forbiddenPublicKeys = new Set([
  "businessId",
  "customerId",
  "jobId",
  "quoteId",
  "itemCode",
  "sku",
  "priceBookVersionNumber",
  "unitCostCentsExGst",
  "unitSellCentsExGst",
  "lineCostCentsExGst",
  "lineSellCentsExGst",
  "totalCostCentsExGst",
  "grossProfitCentsExGst",
  "grossMarginBasisPoints",
  "markupBasisPoints",
  "inputHash",
  "inputSnapshot",
  "outputSnapshot",
  "engineVersion",
  "bucketId",
  "objectPath",
  "logoStoragePath",
  "sha256Checksum",
  "byteSize",
]);

export function generateCustomerResponseToken(
  fill: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => { crypto.getRandomValues(bytes); },
): string {
  const bytes = new Uint8Array(32);
  fill(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

export function isValidCustomerResponseToken(token: string): boolean {
  return /^[0-9a-f]{64}$/i.test(token);
}

export async function hashCustomerResponseToken(token: string): Promise<string> {
  if (!isValidCustomerResponseToken(token)) throw new Error("Customer response token is invalid");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

export function buildCustomerResponseLink(origin: string, token: string): string {
  if (!isValidCustomerResponseToken(token)) throw new Error("Customer response token is invalid");
  const url = new URL("/customer-quote", origin);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

function assertNoForbiddenKeys(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(assertNoForbiddenKeys);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (forbiddenPublicKeys.has(key)) throw new Error(`Public customer quote exposes forbidden field: ${key}`);
    assertNoForbiddenKeys(child);
  }
}

export function assertPublicCustomerQuoteBundle(value: unknown): asserts value is PublicCustomerQuoteBundle {
  assertNoForbiddenKeys(value);
  const bundle = value as Partial<PublicCustomerQuoteBundle> | null;
  if (!bundle || bundle.schemaVersion !== 1 || !bundle.business || !bundle.customer || !bundle.job || !bundle.quote || !bundle.document || !bundle.calculation || !Array.isArray(bundle.lines)) {
    throw new Error("Customer quote response is incomplete");
  }
  if (!bundle.quote.versionId || !Number.isInteger(bundle.quote.versionNumber) || bundle.quote.versionNumber < 1) {
    throw new Error("Customer quote version evidence is invalid");
  }
  for (const key of ["subtotalCentsExGst", "gstCents", "totalCentsIncGst", "depositCentsIncGst"] as const) {
    if (!Number.isSafeInteger(bundle.calculation[key]) || bundle.calculation[key] < 0) {
      throw new Error("Customer quote contains an invalid saved total");
    }
  }
  const lineTotal = bundle.lines.reduce((sum, line) => {
    if (!Number.isSafeInteger(line.lineTotalCentsIncGst) || line.lineTotalCentsIncGst < 0) {
      throw new Error("Customer quote contains an invalid saved line total");
    }
    return sum + line.lineTotalCentsIncGst;
  }, 0);
  if (lineTotal !== bundle.calculation.totalCentsIncGst) {
    throw new Error("Customer quote lines do not match the immutable saved total");
  }
  if (bundle.presentation && typeof bundle.presentation !== "object") throw new Error("Customer quote presentation is invalid");
  if (bundle.branding && typeof bundle.branding !== "object") throw new Error("Customer quote branding is invalid");
  if (bundle.visual && typeof bundle.visual !== "object") throw new Error("Customer quote visual is invalid");
}
