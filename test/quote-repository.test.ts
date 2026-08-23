import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuote } from "../lib/pricing.ts";
import {
  loadQuotePricingContext,
  persistQuoteDraft,
  quoteStoreConfigFromEnv,
  type QuoteStoreConfig,
} from "../lib/quote-repository.ts";

const businessId = "71111111-1111-4111-8111-111111111111";
const config: QuoteStoreConfig = {
  url: "https://example.supabase.co",
  serviceRoleKey: "server-secret",
  businessId,
};

test("quote store remains disabled when no Supabase variables are configured", () => {
  assert.equal(quoteStoreConfigFromEnv(() => undefined), null);
});

test("quote store requires all server variables and validates the business id", () => {
  assert.throws(
    () => quoteStoreConfigFromEnv((name) => name === "SUPABASE_URL" ? config.url : undefined),
    /configured together/
  );
  assert.throws(
    () => quoteStoreConfigFromEnv((name) => ({
      SUPABASE_URL: config.url,
      SUPABASE_SERVICE_ROLE_KEY: config.serviceRoleKey,
      SUPABASE_BUSINESS_ID: "not-a-uuid",
    } as Record<string, string>)[name]),
    /must be a UUID/
  );
});

test("loads tenant pricing context through the trusted RPC", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return Response.json({
      businessId,
      currencyCode: "AUD",
      gstRegistered: true,
      gstRateBasisPoints: 1000,
      defaultMarkupBasisPoints: 3000,
      depositBasisPoints: 0,
      depositItemTypes: ["material"],
      quoteNumberPrefix: "Q",
      defaultQuoteValidDays: 30,
      paymentTerms: null,
      items: [],
    });
  };

  const result = await loadQuotePricingContext(config, fetcher as typeof fetch);
  assert.equal(result.businessId, businessId);
  assert.equal(calls[0].url, `${config.url}/rest/v1/rpc/get_business_quote_context`);
  assert.equal(calls[0].init?.method, "POST");
  assert.equal((calls[0].init?.headers as Record<string, string>).apikey, config.serviceRoleKey);
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { p_business_id: businessId });
});

test("rejects pricing context for another business", async () => {
  const fetcher = async () => Response.json({ businessId: crypto.randomUUID(), currencyCode: "AUD", items: [] });
  await assert.rejects(() => loadQuotePricingContext(config, fetcher as typeof fetch), /unexpected business/);
});

test("persists a channel-neutral manual draft through one transactional RPC", async () => {
  const calculation = calculateQuote({
    businessId,
    currencyCode: "AUD",
    gstRegistered: true,
    gstRateBasisPoints: 1000,
    defaultMarkupBasisPoints: 3000,
    depositBasisPoints: 0,
    depositItemTypes: ["material"],
    lines: [{
      lineId: "line-1",
      itemCode: "PAV-001",
      itemName: "Concrete paver",
      itemType: "material",
      unitCode: "m2",
      quantity: "10",
      pricingMode: "cost_plus",
      unitCostCentsExGst: 3200,
      unitSellCentsExGst: null,
      wasteBasisPoints: 1000,
      gstApplicable: true,
      source: { kind: "price_book_item_version", itemId: "7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", version: 1 },
    }],
  });
  let requestBody: Record<string, unknown> | undefined;
  const fetcher = async (_url: string | URL | Request, init?: RequestInit) => {
    requestBody = JSON.parse(String(init?.body));
    return Response.json({
      customerId: crypto.randomUUID(),
      jobId: crypto.randomUUID(),
      quoteId: crypto.randomUUID(),
      quoteNumber: 1,
      versionId: crypto.randomUUID(),
      versionNumber: 1,
      pricingSnapshotId: crypto.randomUUID(),
    });
  };

  const persisted = await persistQuoteDraft(config, {
    customer: {
      displayName: "Test Customer",
      externalSource: "manual",
      externalId: "manual-customer-1",
    },
    job: {
      label: "Driveway",
      externalSource: "manual",
      externalId: "manual-job-1",
    },
    calculation,
    document: {
      customerMessage: "Quote draft",
      assumptions: [],
      internalNotes: [],
      confirmationItems: [],
    },
  }, fetcher as typeof fetch);

  assert.equal(persisted.quoteNumber, 1);
  assert.equal(
    (requestBody?.p_customer as Record<string, unknown>).externalSource,
    "manual"
  );
  assert.equal(
    (requestBody?.p_job as Record<string, unknown>).externalSource,
    "manual"
  );
  assert.equal((requestBody?.p_calculation as Record<string, unknown>).inputHash, calculation.inputHash);
  assert.deepEqual(
    ((requestBody?.p_calculation as Record<string, unknown>).lines as Array<Record<string, unknown>>)[0].source,
    { kind: "price_book_item_version", itemId: "7aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", version: 1 }
  );
});

test("refuses to persist a calculation for another tenant", async () => {
  const calculation = calculateQuote({
    businessId: crypto.randomUUID(),
    currencyCode: "AUD",
    gstRegistered: false,
    gstRateBasisPoints: 1000,
    defaultMarkupBasisPoints: 3000,
    lines: [{
      lineId: "line-1",
      itemCode: "FEE-001",
      itemName: "Call-out fee",
      itemType: "fee",
      unitCode: "fixed",
      quantity: "1",
      pricingMode: "fixed_sell",
      unitCostCentsExGst: null,
      unitSellCentsExGst: 10000,
      source: { kind: "price_book_item_version", itemId: crypto.randomUUID(), version: 1 },
    }],
  });

  await assert.rejects(() => persistQuoteDraft(config, {
    customer: { displayName: "Test", externalSource: "telegram_google_drive", externalId: "customer" },
    job: { label: "Test", externalSource: "telegram_google_drive", externalId: "job" },
    calculation,
    document: { customerMessage: "Draft", assumptions: [], internalNotes: [], confirmationItems: [] },
  }), /does not match/);
});

test("surfaces a bounded Supabase RPC error", async () => {
  const fetcher = async () => new Response("database rejected payload", { status: 400 });
  await assert.rejects(
    () => loadQuotePricingContext(config, fetcher as typeof fetch),
    /get_business_quote_context failed \(400\): database rejected payload/
  );
});
