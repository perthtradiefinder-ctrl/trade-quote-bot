import test from "node:test";
import assert from "node:assert/strict";
import {
  ApplicationApiError,
  callApplicationRpc,
  parseApplicationBody,
  parseApplicationResource,
  parseIdempotencyKey,
  safeApplicationDiagnostic,
} from "../lib/application-api.ts";

const businessId = "11111111-1111-4111-8111-111111111111";
const idempotencyKey = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("parses only the three channel-neutral application resources", () => {
  assert.equal(parseApplicationResource("/api/application/customer"), "customer");
  assert.equal(parseApplicationResource("/api/application/job"), "job");
  assert.equal(parseApplicationResource("/api/application/quote-version"), "quote-version");
  assert.throws(() => parseApplicationResource("/api/application/admin"), /INVALID_REQUEST/);
});

test("requires a UUID idempotency key", () => {
  assert.equal(parseIdempotencyKey(` ${idempotencyKey} `), idempotencyKey);
  assert.throws(() => parseIdempotencyKey(null), /INVALID_REQUEST/);
  assert.throws(() => parseIdempotencyKey("same-button-tap"), /INVALID_REQUEST/);
});

test("accepts bounded JSON with a business UUID", () => {
  assert.deepEqual(parseApplicationBody(JSON.stringify({ businessId, customer: {} })), {
    businessId,
    customer: {},
  });
  assert.throws(() => parseApplicationBody("not-json"), /INVALID_REQUEST/);
  assert.throws(() => parseApplicationBody(JSON.stringify({ businessId: "other" })), /INVALID_REQUEST/);
  assert.throws(() => parseApplicationBody(JSON.stringify({ businessId }), 3), /INVALID_REQUEST/);
});

test("customer calls use the authenticated RPC contract", async () => {
  let received: unknown;
  const client = {
    async rpc(functionName: string, parameters: unknown) {
      received = { functionName, parameters };
      return { data: { customerId: crypto.randomUUID(), created: true }, error: null };
    },
  };

  const result = await callApplicationRpc({
    client: client as never,
    resource: "customer",
    businessId,
    idempotencyKey,
    body: { businessId, customer: { displayName: "Alice" } },
  });
  assert.equal(result.created, true);
  assert.deepEqual(received, {
    functionName: "api_upsert_customer",
    parameters: {
      p_business_id: businessId,
      p_idempotency_key: idempotencyKey,
      p_customer: { displayName: "Alice" },
    },
  });
});

test("job calls preserve the selected business boundary", async () => {
  let received: unknown;
  const client = {
    async rpc(functionName: string, parameters: unknown) {
      received = { functionName, parameters };
      return { data: { jobId: crypto.randomUUID(), created: true }, error: null };
    },
  };
  await callApplicationRpc({
    client: client as never,
    resource: "job",
    businessId,
    idempotencyKey,
    body: { businessId, job: { label: "Driveway" } },
  });
  assert.deepEqual(received, {
    functionName: "api_upsert_job",
    parameters: {
      p_business_id: businessId,
      p_idempotency_key: idempotencyKey,
      p_job: { label: "Driveway" },
    },
  });
});

test("quote calls send saved pricing input to one transactional RPC", async () => {
  const customerId = crypto.randomUUID();
  const jobId = crypto.randomUUID();
  let received: any;
  const client = {
    async rpc(functionName: string, parameters: unknown) {
      received = { functionName, parameters };
      return { data: { quoteId: crypto.randomUUID(), versionNumber: 1 }, error: null };
    },
  };
  await callApplicationRpc({
    client: client as never,
    resource: "quote-version",
    businessId,
    idempotencyKey,
    body: {
      businessId,
      customerId,
      jobId,
      calculation: { calculationVersion: "pricing-v1" },
      document: { quantitiesConfirmed: true },
    },
  });
  assert.equal(received.functionName, "api_create_quote_version");
  assert.equal(received.parameters.p_customer_id, customerId);
  assert.equal(received.parameters.p_job_id, jobId);
  assert.deepEqual(received.parameters.p_calculation, { calculationVersion: "pricing-v1" });
  assert.deepEqual(received.parameters.p_document, { quantitiesConfirmed: true });
});

for (const [databaseCode, expectedStatus, expectedCode] of [
  ["42501", 403, "ACCESS_DENIED"],
  ["22023", 400, "INVALID_REQUEST"],
  ["23505", 409, "CONFLICT"],
  ["55000", 409, "QUOTE_LOCKED"],
] as const) {
  test(`maps database ${databaseCode} to bounded ${expectedCode}`, async () => {
    const client = {
      async rpc() {
        return { data: null, error: { code: databaseCode, message: "private diagnostic" } };
      },
    };
    await assert.rejects(
      callApplicationRpc({
        client: client as never,
        resource: "customer",
        businessId,
        idempotencyKey,
        body: { customer: {} },
      }),
      (error: unknown) => {
        assert.ok(error instanceof ApplicationApiError);
        assert.equal(error.status, expectedStatus);
        assert.equal(error.code, expectedCode);
        return true;
      },
    );
  });
}

test("unexpected database errors become a user-safe availability error", async () => {
  const client = {
    async rpc() {
      return { data: null, error: { code: "XX000", message: "secret relation detail" } };
    },
  };
  await assert.rejects(
    callApplicationRpc({
      client: client as never,
      resource: "customer",
      businessId,
      idempotencyKey,
      body: { customer: {} },
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApplicationApiError);
      assert.equal(error.status, 500);
      assert.equal(error.code, "API_UNAVAILABLE");
      assert.deepEqual(safeApplicationDiagnostic(error), {
        publicCode: "API_UNAVAILABLE",
        databaseCode: "XX000",
        databaseMessage: "secret relation detail",
      });
      assert.equal(JSON.stringify({ error: error.code }), '{"error":"API_UNAVAILABLE"}');
      return true;
    },
  );
});

test("invalid RPC responses do not leak into the application", async () => {
  const client = { async rpc() { return { data: "wrong", error: null }; } };
  await assert.rejects(
    callApplicationRpc({
      client: client as never,
      resource: "job",
      businessId,
      idempotencyKey,
      body: { job: {} },
    }),
    /API_UNAVAILABLE/,
  );
});
