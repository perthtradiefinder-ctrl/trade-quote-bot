import type { SupabaseClient } from "@supabase/supabase-js";

export const APPLICATION_RESOURCES = ["customer", "job", "quote-version"] as const;
export type ApplicationResource = (typeof APPLICATION_RESOURCES)[number];

export type ApplicationApiErrorCode =
  | "INVALID_REQUEST"
  | "ACCESS_DENIED"
  | "CONFLICT"
  | "QUOTE_LOCKED"
  | "API_UNAVAILABLE";

export class ApplicationApiError extends Error {
  readonly status: 400 | 403 | 409 | 500;
  readonly code: ApplicationApiErrorCode;
  readonly diagnostic?: unknown;

  constructor(status: 400 | 403 | 409 | 500, code: ApplicationApiErrorCode, diagnostic?: unknown) {
    super(code);
    this.name = "ApplicationApiError";
    this.status = status;
    this.code = code;
    this.diagnostic = diagnostic;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseApplicationResource(pathname: string): ApplicationResource {
  const resource = pathname.split("/").filter(Boolean).at(-1);
  if (APPLICATION_RESOURCES.includes(resource as ApplicationResource)) {
    return resource as ApplicationResource;
  }
  throw new ApplicationApiError(400, "INVALID_REQUEST");
}

export function parseIdempotencyKey(value: string | null): string {
  const clean = value?.trim() ?? "";
  if (!UUID_PATTERN.test(clean)) throw new ApplicationApiError(400, "INVALID_REQUEST");
  return clean;
}

export function parseApplicationBody(raw: string, maximumBytes = 256_000): Record<string, unknown> {
  if (new TextEncoder().encode(raw).byteLength > maximumBytes) {
    throw new ApplicationApiError(400, "INVALID_REQUEST");
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || !UUID_PATTERN.test(String(value.businessId ?? ""))) {
      throw new ApplicationApiError(400, "INVALID_REQUEST");
    }
    return value;
  } catch (error) {
    if (error instanceof ApplicationApiError) throw error;
    throw new ApplicationApiError(400, "INVALID_REQUEST", error);
  }
}

function mapDatabaseError(error: unknown): ApplicationApiError {
  const code = isRecord(error) && typeof error.code === "string" ? error.code : "";
  const message = isRecord(error) && typeof error.message === "string" ? error.message : "";

  if (code === "42501") return new ApplicationApiError(403, "ACCESS_DENIED", error);
  if (code === "22023" || code === "22P02" || code === "23514") {
    return new ApplicationApiError(400, "INVALID_REQUEST", error);
  }
  if (code === "23505") return new ApplicationApiError(409, "CONFLICT", error);
  if (code === "55000") return new ApplicationApiError(409, "QUOTE_LOCKED", error);
  if (/accepted quotes/i.test(message)) return new ApplicationApiError(409, "QUOTE_LOCKED", error);
  return new ApplicationApiError(500, "API_UNAVAILABLE", error);
}

export async function callApplicationRpc(input: {
  client: Pick<SupabaseClient, "rpc">;
  resource: ApplicationResource;
  businessId: string;
  idempotencyKey: string;
  body: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  let functionName: string;
  let parameters: Record<string, unknown>;

  if (input.resource === "customer") {
    functionName = "api_upsert_customer";
    parameters = {
      p_business_id: input.businessId,
      p_idempotency_key: input.idempotencyKey,
      p_customer: input.body.customer,
    };
  } else if (input.resource === "job") {
    functionName = "api_upsert_job";
    parameters = {
      p_business_id: input.businessId,
      p_idempotency_key: input.idempotencyKey,
      p_job: input.body.job,
    };
  } else {
    functionName = "api_create_quote_version";
    parameters = {
      p_business_id: input.businessId,
      p_idempotency_key: input.idempotencyKey,
      p_customer_id: input.body.customerId,
      p_job_id: input.body.jobId,
      p_calculation: input.body.calculation,
      p_document: input.body.document,
    };
  }

  const { data, error } = await input.client.rpc(functionName, parameters);
  if (error) throw mapDatabaseError(error);
  if (!isRecord(data)) throw new ApplicationApiError(500, "API_UNAVAILABLE");
  return data;
}

export function safeApplicationDiagnostic(error: ApplicationApiError): Record<string, unknown> {
  const diagnostic = isRecord(error.diagnostic) ? error.diagnostic : {};
  return {
    publicCode: error.code,
    databaseCode: typeof diagnostic.code === "string" ? diagnostic.code : null,
    databaseMessage: typeof diagnostic.message === "string"
      ? diagnostic.message.slice(0, 300)
      : null,
  };
}
