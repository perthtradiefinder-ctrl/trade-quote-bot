import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import {
  assertPublicCustomerQuoteBundle,
  buildCustomerResponseLink,
  generateCustomerResponseToken,
  hashCustomerResponseToken,
  isValidCustomerResponseToken,
  type PublicCustomerQuoteBundle,
} from "../lib/customer-response.ts";
import customerResponseHandler from "../netlify/quickquote-functions/customer-response.mts";

const rawToken = "12".repeat(32);
const serviceKey = "test-service-secret-never-browser-visible";

function publicBundle(): PublicCustomerQuoteBundle {
  return {
    schemaVersion: 1,
    business: { displayName: "Gate 5 Paving", legalName: "Gate 5 Paving Pty Ltd", gstRegistered: true, currencyCode: "AUD" },
    customer: { displayName: "Alice Customer", email: "alice@example.com" },
    job: { label: "Driveway paving", suburb: "Perth", state: "WA", postcode: "6000" },
    quote: {
      quoteNumber: 51,
      status: "sent",
      versionId: "81888888-8888-4888-8888-888888888881",
      versionNumber: 1,
      createdAt: "2026-09-09T00:00:00Z",
    },
    document: {
      customerMessage: "Supply and install approved paving.",
      assumptions: [],
      exclusions: [],
      paymentTerms: "Due within seven days",
      validUntil: "2026-10-09",
    },
    calculation: {
      subtotalCentsExGst: 10_000,
      gstCents: 1_000,
      totalCentsIncGst: 11_000,
      depositCentsIncGst: 0,
    },
    lines: [{ itemName: "Approved paving works", itemType: "material", lineTotalCentsIncGst: 11_000 }],
  };
}

function installNetlifyEnv(): void {
  Object.defineProperty(globalThis, "Netlify", {
    configurable: true,
    value: {
      env: {
        get(name: string): string | undefined {
          if (name === "VITE_SUPABASE_URL") return "https://project.supabase.co";
          if (name === "SUPABASE_SECRET_KEY") return serviceKey;
          return undefined;
        },
      },
    },
  });
}

test("customer token is 256-bit, hashes deterministically and remains in the URL fragment", async () => {
  const token = generateCustomerResponseToken((bytes) => bytes.fill(0xab));
  assert.equal(token, "ab".repeat(32));
  assert.equal(token.length, 64);
  assert.equal(isValidCustomerResponseToken(token), true);
  assert.equal(await hashCustomerResponseToken(token), createHash("sha256").update(token).digest("hex"));

  const link = buildCustomerResponseLink("https://quickquote.example", token);
  const url = new URL(link);
  assert.equal(url.pathname, "/customer-quote");
  assert.equal(url.search, "");
  assert.equal(url.hash, `#token=${token}`);
});

test("public bundle accepts only exact saved customer totals and excludes internal finance data", () => {
  const bundle = publicBundle();
  assert.doesNotThrow(() => assertPublicCustomerQuoteBundle(bundle));

  const mismatched = structuredClone(bundle);
  mismatched.calculation.totalCentsIncGst += 1;
  assert.throws(() => assertPublicCustomerQuoteBundle(mismatched), /immutable saved total/);

  const leaked = { ...bundle, grossProfitCentsExGst: 5_000 };
  assert.throws(() => assertPublicCustomerQuoteBundle(leaked), /forbidden field/);
});

test("public view endpoint hashes the raw token and sends only the hash to trusted RPCs", async () => {
  installNetlifyEnv();
  const calls: Array<{ url: string; body: Record<string, unknown>; headers: Headers }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    const headers = new Headers(init?.headers);
    calls.push({ url, body, headers });
    if (url.endsWith("/service_check_api_rate_limit")) {
      return new Response(JSON.stringify({ allowed: true, retryAfterSeconds: 0 }), { status: 200 });
    }
    return new Response(JSON.stringify({
      bundle: publicBundle(),
      recipientName: "Alice Customer",
      recipientEmail: "alice@example.com",
      expiresAt: "2026-10-09T00:00:00Z",
      firstViewed: true,
      responses: [],
    }), { status: 200 });
  };

  try {
    const response = await customerResponseHandler(
      new Request("https://quickquote.example/api/customer-response", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "Gate 5 test" },
        body: JSON.stringify({ action: "view", token: rawToken }),
      }),
      { ip: "203.0.113.10" } as never,
    );
    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.p_token_hash, createHash("sha256").update(rawToken).digest("hex"));
    assert.equal(JSON.stringify(calls).includes(rawToken), false);
    assert.equal(calls[1].headers.get("authorization"), `Bearer ${serviceKey}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invalid token is rejected before any database call", async () => {
  installNetlifyEnv();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("must not run");
  };
  try {
    const response = await customerResponseHandler(
      new Request("https://quickquote.example/api/customer-response", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "view", token: "not-a-token" }),
      }),
      { ip: "203.0.113.10" } as never,
    );
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("response endpoint accepts intent only and cannot receive altered quote totals", async () => {
  installNetlifyEnv();
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url, body });
    if (url.endsWith("/service_check_api_rate_limit")) {
      return new Response(JSON.stringify({ allowed: true, retryAfterSeconds: 0 }), { status: 200 });
    }
    return new Response(JSON.stringify({
      responseId: "response-id",
      responseType: "accept",
      quoteVersionId: "81888888-8888-4888-8888-888888888881",
      acceptanceId: "acceptance-id",
      recordedAt: "2026-09-09T00:00:00Z",
      duplicate: false,
    }), { status: 200 });
  };

  try {
    const response = await customerResponseHandler(
      new Request("https://quickquote.example/api/customer-response", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "respond",
          token: rawToken,
          idempotencyKey: "81eeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
          responseType: "accept",
          responderName: "Alice Customer",
          responderEmail: "alice@example.com",
          totalCentsIncGst: 1,
          grossProfitCentsExGst: 999_999,
        }),
      }),
      { ip: "203.0.113.10" } as never,
    );
    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    const rpcBody = calls[1].body;
    assert.equal("totalCentsIncGst" in rpcBody, false);
    assert.equal("grossProfitCentsExGst" in rpcBody, false);
    assert.deepEqual(Object.keys(rpcBody).sort(), [
      "p_idempotency_key",
      "p_question_text",
      "p_request_ip_hash",
      "p_responder_email",
      "p_responder_name",
      "p_response_type",
      "p_token_hash",
      "p_user_agent",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
