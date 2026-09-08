import assert from "node:assert/strict";
import test from "node:test";

import generateMakeover, { config as generateConfig } from "../netlify/quickquote-functions/generate-makeover.mts";
import submitMakeoverLead, { config as leadConfig, storageMode } from "../netlify/quickquote-functions/submit-makeover-lead.mts";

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

test("non-production deploys use deploy-scoped Blobs even when live Supabase credentials exist", () => {
  setNetlifyEnv({
    CONTEXT: "deploy-preview",
    VITE_SUPABASE_URL: "https://production.example.supabase.co",
    SUPABASE_SECTET_KEY: "production-secret-placeholder",
  });

  assert.equal(storageMode(), "preview-deploy-blobs");
});

test("explicit preview flag overrides an ambiguous production context", () => {
  setNetlifyEnv({
    CONTEXT: "production",
    MAKEOVER_PREVIEW_ONLY: "1",
    VITE_SUPABASE_URL: "https://production.example.supabase.co",
    SUPABASE_SECTET_KEY: "production-secret-placeholder",
  });

  assert.equal(storageMode(), "preview-deploy-blobs");
});

test("production retains the existing Supabase storage path", () => {
  setNetlifyEnv({ CONTEXT: "production" });
  assert.equal(storageMode(), "production-supabase");
});
