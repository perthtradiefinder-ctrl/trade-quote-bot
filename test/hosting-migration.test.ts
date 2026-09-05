import assert from "node:assert/strict";
import test from "node:test";

import { extractJobIntakeServer, JobIntakeServerError } from "../lib/extract-job-core.ts";
import { proxySupabaseFunction } from "../functions/_shared/supabase-proxy.ts";

const businessId = "11111111-1111-1111-1111-111111111111";

const exactScopeCase = `1.5 metre wide access down the side of the house and through the garage to the backyard.
New paving area is 38.42 sqm.
Remove existing pavers from 18 sqm only.
Remove 50 mm of soil from 25 msq only.`;

test("Cloudflare API proxy preserves the Supabase function route, authorization and body", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const fetchStub = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const response = await proxySupabaseFunction({
    request: new Request("https://preview.quickquote.pages.dev/api/extract-job?source=uat", {
      method: "POST",
      headers: {
        authorization: "Bearer signed-in-user-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ businessId, text: exactScopeCase, images: [] }),
    }),
    env: { SUPABASE_FUNCTIONS_BASE_URL: "https://example.supabase.co/functions/v1/" },
  }, "extract-job", fetchStub);

  assert.equal(response.status, 200);
  assert.equal(capturedUrl, "https://example.supabase.co/functions/v1/extract-job?source=uat");
  assert.equal(capturedInit?.method, "POST");
  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get("authorization"), "Bearer signed-in-user-token");
  assert.equal(headers.get("content-type"), "application/json");
  const bodyText = new TextDecoder().decode(capturedInit?.body as ArrayBuffer);
  const body = JSON.parse(bodyText) as { businessId: string; text: string; images: unknown[] };
  assert.equal(body.businessId, businessId);
  assert.equal(body.text, exactScopeCase);
  assert.deepEqual(body.images, []);
});

test("Supabase extraction core preserves the exact 38.42/18/25 scope through the hosting migration", async () => {
  const aiResult = {
    serviceType: "Remove and replace paving",
    areaM2: 38.42,
    excavationDepthMm: 18,
    baseDepthMm: null,
    beddingDepthMm: null,
    edgingM: null,
    accessNotes: "1.5 metre wide access down the side of the house and through the garage.",
    materialNotes: null,
    demolitionNotes: "Remove existing pavers from 18 sqm; remove 50 mm of soil from 25 msq.",
    otherNotes: [],
    requiresConfirmation: ["excavationAreaM2", "excavationDepthMm", "existingPaversRemovalAreaM2", "demolitionNotes"],
  };

  const fetchStub = async (input: string | URL | Request): Promise<Response> => {
    const url = String(input);
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "22222222-2222-2222-2222-222222222222" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/business_members")) {
      return new Response(JSON.stringify([{ business_id: businessId }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url === "https://api.openai.com/v1/responses") {
      return new Response(JSON.stringify({
        output: [{ content: [{ type: "output_text", text: JSON.stringify(aiResult) }] }],
      }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const result = await extractJobIntakeServer({
    accessToken: "signed-in-user-token",
    businessId,
    text: exactScopeCase,
    images: [],
  }, {
    supabaseUrl: "https://example.supabase.co",
    supabasePublishableKey: "sb_publishable_test",
    openAiApiKey: "test-openai-key",
  }, fetchStub);

  assert.equal(result.areaM2, 38.42);
  assert.equal(result.existingPaversRemovalAreaM2, 18);
  assert.equal(result.excavationAreaM2, 25);
  assert.equal(result.excavationDepthMm, 50);
  assert.deepEqual(result.requiresConfirmation, []);
});

test("Supabase extraction core still denies users without active business membership", async () => {
  const fetchStub = async (input: string | URL | Request): Promise<Response> => {
    const url = String(input);
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "22222222-2222-2222-2222-222222222222" }), { status: 200 });
    }
    if (url.includes("/rest/v1/business_members")) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  await assert.rejects(
    () => extractJobIntakeServer({
      accessToken: "signed-in-user-token",
      businessId,
      text: exactScopeCase,
      images: [],
    }, {
      supabaseUrl: "https://example.supabase.co",
      supabasePublishableKey: "sb_publishable_test",
      openAiApiKey: "test-openai-key",
    }, fetchStub),
    (error: unknown) => error instanceof JobIntakeServerError && error.statusCode === 403 && error.message === "Business access denied",
  );
});


test("Cloudflare API proxy fails closed when the preview Supabase upstream is missing", async () => {
  let fetchCalled = false;
  const fetchStub = async (): Promise<Response> => {
    fetchCalled = true;
    return new Response(null, { status: 200 });
  };

  const response = await proxySupabaseFunction({
    request: new Request("https://preview.quickquote.pages.dev/api/calculate-quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ areaM2: 38.42 }),
    }),
    env: {},
  }, "calculate-quote", fetchStub);

  assert.equal(response.status, 503);
  assert.equal(fetchCalled, false);
  assert.deepEqual(await response.json(), {
    error: "Non-production Supabase function URL is not configured",
  });
});
