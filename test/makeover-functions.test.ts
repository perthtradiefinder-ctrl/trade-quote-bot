import assert from "node:assert/strict";
import test from "node:test";

import generateMakeover, { config as generateConfig } from "../netlify/quickquote-functions/generate-makeover.mts";
import submitMakeoverLead, { config as leadConfig } from "../netlify/quickquote-functions/submit-makeover-lead.mts";

function setNetlifyEnv(values: Record<string, string> = {}): void {
  (globalThis as typeof globalThis & { Netlify: { env: { get(name: string): string | undefined } } }).Netlify = {
    env: {
      get(name: string) {
        return values[name];
      },
    },
  };
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return await response.json() as Record<string, unknown>;
}

test("Makeover functions expose direct /api routes", () => {
  assert.equal(generateConfig.path, "/api/generate-makeover");
  assert.equal(leadConfig.path, "/api/submit-makeover-lead");
});

test("generate-makeover rejects unsupported methods and missing images before using OpenAI", async () => {
  setNetlifyEnv();

  const getResponse = await generateMakeover(new Request("https://preview.example/api/generate-makeover"), undefined as never);
  assert.equal(getResponse.status, 405);
  assert.equal(getResponse.headers.get("allow"), "POST");

  const postResponse = await generateMakeover(new Request("https://preview.example/api/generate-makeover", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }), undefined as never);
  assert.equal(postResponse.status, 400);
  assert.match(String((await json(postResponse)).error), /Photo and paving-area mask are required/);
});

test("submit-makeover-lead validates contact details before storage", async () => {
  setNetlifyEnv({ CONTEXT: "deploy-preview" });

  const response = await submitMakeoverLead(new Request("https://preview.example/api/submit-makeover-lead", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }), undefined as never);

  assert.equal(response.status, 400);
  assert.match(String((await json(response)).error), /Name, suburb and either mobile or email are required/);
});

test("deploy previews cannot fall through to live Supabase credentials", async () => {
  setNetlifyEnv({
    CONTEXT: "deploy-preview",
    VITE_SUPABASE_URL: "https://production.example.supabase.co",
    SUPABASE_SECTET_KEY: "production-secret-placeholder",
  });

  const response = await submitMakeoverLead(new Request("https://preview.example/api/submit-makeover-lead", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      source: "test",
      projectType: "Driveway",
      measuredAreaM2: 20,
      wastePercent: 7,
      orderAreaM2: 21.4,
      paver: { id: "test", name: "Test Paver", colour: "Grey", size: "200 x 200", guidePricePerM2: 50 },
      pattern: "stretcher",
      guideMaterialTotal: 1070,
      previewType: "concept",
      contact: { name: "Preview Test", suburb: "Tapping", phone: "0400000000" },
    }),
  }), undefined as never);

  assert.equal(response.status, 503);
  const body = await json(response);
  assert.equal(body.code, "MAKEOVER_PREVIEW_STORAGE_NOT_CONFIGURED");
});
