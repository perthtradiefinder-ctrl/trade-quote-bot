import test from "node:test";
import assert from "node:assert/strict";
import { buildQuoteDeskRecords, validateQuoteDeskIntake, type QuoteDeskIntake } from "../src/features/quote-desk/intake.ts";

function valid(): QuoteDeskIntake {
  return {
    customerName: "Sam Example", email: "sam@example.com", phone: "", jobLabel: "Carramar driveway",
    serviceType: "Remove and replace paving", addressLine1: "1 Example Road", suburb: "Carramar",
    postcode: "6031", areaM2: "45", areaConfirmed: true, description: "Remove paving and prepare new base",
    siteNotes: "Restricted access", customerPermission: true,
  };
}

test("intake creates contractor-scoped customer and job input, not a priced quote", () => {
  const built = buildQuoteDeskRecords(valid());
  assert.equal(built.customer.displayName, "Sam Example");
  assert.equal(built.job.state, "WA");
  assert.match(built.job.siteNotes, /45 m²/);
  assert.equal(built.quoteBuilderArea, "45");
  assert.equal("totalCentsIncGst" in built.job, false);
});

test("intake requires customer permission and contact details", () => {
  const form = valid();
  form.customerPermission = false;
  form.email = "";
  assert.ok(validateQuoteDeskIntake(form).some((x) => x.includes("permission")));
  assert.ok(validateQuoteDeskIntake(form).some((x) => x.includes("email or phone")));
});

test("unverified measurements do not prefill the quote wizard", () => {
  const form = valid(); form.areaConfirmed = false;
  const built = buildQuoteDeskRecords(form);
  assert.equal(built.quoteBuilderArea, null);
  assert.match(built.job.siteNotes, /unverified/);
});

test("confirmed measurements require a valid bounded area", () => {
  const form = valid(); form.areaM2 = "";
  assert.ok(validateQuoteDeskIntake(form).some((x) => x.includes("measured area")));
  form.areaM2 = "-45";
  assert.ok(validateQuoteDeskIntake(form).some((x) => x.includes("Area must")));
});

test("intake rejects invalid contacts, missing address and unsupported trades", () => {
  const form = valid();
  form.email = "bad";
  form.addressLine1 = "";
  form.serviceType = "Electrical rewiring";
  assert.equal(validateQuoteDeskIntake(form).length, 3);
});
