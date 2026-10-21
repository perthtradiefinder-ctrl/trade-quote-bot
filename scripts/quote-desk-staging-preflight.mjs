#!/usr/bin/env node
/**
 * Non-destructive staging isolation preflight.
 * Never run a live customer UAT against the production Supabase project.
 */
import { pathToFileURL } from "node:url";

export function stagingIsolationCheck({ productionUrl, stagingUrl, deployContext, productionRef } = {}) {
  const failures = [];
  const parse = (value, label) => {
    if (!value) {
      failures.push(label + " is not configured.");
      return null;
    }
    try {
      const u = new URL(value);
      if (!["http:", "https:"].includes(u.protocol)) throw new Error("protocol");
      return u;
    } catch {
      failures.push(label + " is not a valid HTTP(S) URL.");
      return null;
    }
  };
  const production = parse(productionUrl, "TQG_PRODUCTION_SUPABASE_URL");
  const staging = parse(stagingUrl, "TQG_STAGING_SUPABASE_URL");
  if (production && staging && production.origin === staging.origin) {
    failures.push("Staging and production share the same Supabase origin.");
  }
  if (production && staging && staging.hostname === production.hostname) {
    failures.push("Staging and production have the same Supabase host.");
  }
  if (staging && productionRef && staging.hostname.includes(productionRef)) {
    failures.push("Staging URL contains the production project reference.");
  }
  if (staging && !staging.hostname.endsWith(".supabase.co") && staging.hostname !== "localhost" && staging.hostname !== "127.0.0.1") {
    failures.push("Staging URL does not identify a recognised Supabase test host.");
  }
  if (deployContext === "production") {
    failures.push("Staging UAT must never execute from a production deployment context.");
  }
  return { ok: failures.length === 0, failures };
}

function run() {
  const result = stagingIsolationCheck({
    productionUrl: process.env.TQG_PRODUCTION_SUPABASE_URL,
    stagingUrl: process.env.TQG_STAGING_SUPABASE_URL,
    productionRef: process.env.TQG_PRODUCTION_SUPABASE_REF,
    deployContext: process.env.CONTEXT,
  });
  if (result.ok) {
    console.log("PASS: staging backend differs from production. Use a staging-only test account.");
  } else {
    console.error("BLOCKED: staging backend is missing or not isolated.");
    for (const reason of [...new Set(result.failures)]) console.error("- " + reason);
    process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
