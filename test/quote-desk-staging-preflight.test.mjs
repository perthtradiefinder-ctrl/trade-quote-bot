import test from "node:test";
import assert from "node:assert/strict";
import { stagingIsolationCheck } from "../scripts/quote-desk-staging-preflight.mjs";

const productionUrl="https://prod123.supabase.co";
const stagingUrl="https://test456.supabase.co";

test("same backend is always blocked", () => {
  const x=stagingIsolationCheck({productionUrl, stagingUrl:productionUrl,deployContext:"deploy-preview",productionRef:"prod123"});
  assert.equal(x.ok,false);
  assert.match(x.failures.join(" "),/same Supabase/);
});

test("separate staging backend passes URL isolation checks", () => {
  assert.deepEqual(stagingIsolationCheck({productionUrl,stagingUrl,deployContext:"deploy-preview",productionRef:"prod123"}),{ok:true,failures:[]});
});

test("fails closed on missing URLs and production context", () => {
  const x=stagingIsolationCheck({stagingUrl,deployContext:"production"});
  assert.equal(x.ok,false);
  assert.ok(x.failures.some(y=>y.includes("not configured")));
  assert.ok(x.failures.some(y=>y.includes("production deployment")));
});

test("rejects staging URL containing production project ref", () => {
  const x=stagingIsolationCheck({productionUrl,stagingUrl:"https://prod123.evil.example",productionRef:"prod123"});
  assert.equal(x.ok,false);
  assert.ok(x.failures.some(y=>y.includes("project reference")));
});
