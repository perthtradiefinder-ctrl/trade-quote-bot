import { readFile } from "node:fs/promises";

const [workflowText, specification, checklist, wireframe, wireframeBoard, logo, packageText, roadmap] = await Promise.all([
  readFile("docs/quote-agent/stage-8/product-workflow.json", "utf8"),
  readFile("docs/quote-agent/10-stage-8-product-workflow-lock.md", "utf8"),
  readFile("docs/quote-agent/11-v1-release-acceptance-checklist.md", "utf8"),
  readFile("docs/quote-agent/stage-8/mobile-wireframes.html", "utf8"),
  readFile("docs/quote-agent/stage-8/mobile-wireframe-board.svg", "utf8"),
  readFile("docs/quote-agent/stage-8/quickquote-text-logo.svg", "utf8"),
  readFile("package.json", "utf8"),
  readFile("docs/quote-agent/09-roadmap-to-launch.md", "utf8"),
]);

const workflow = JSON.parse(workflowText);
const packageJson = JSON.parse(packageText);
let checks = 0;

function check(condition, message) {
  if (!condition) throw new Error(`Stage 8 workflow check failed: ${message}`);
  checks += 1;
}

function sameMembers(actual, expected) {
  return actual.length === expected.length && expected.every((value) => actual.includes(value));
}

function occurrences(text, fragment) {
  return text.split(fragment).length - 1;
}

check(workflow.schemaVersion === 1, "workflow schema version must be 1");
check(workflow.stage === 8, "workflow stage must be 8");
check(workflow.status === "approved", "Stage 8 must record Norm's completed approval gate");
check(workflow.release.channel === "mobile_web", "release channel must be mobile web");
check(workflow.release.minimumSupportedWidthCssPx === 375, "minimum supported width must be 375 CSS pixels");
check(workflow.release.nativeApp === false, "V1 must not be a native app");
check(workflow.release.telegramDependency === false, "V1 must have no Telegram dependency");
check(workflow.release.happyPathCanCompleteWithoutOptionalIntegrations === true, "the core happy path must not need optional integrations");
check(workflow.release.excluded.includes("telegram"), "Telegram must be explicitly excluded");
check(!workflow.release.coreLaunchCapabilities.includes("telegram"), "Telegram cannot be a core capability");

const coreCapabilities = new Set(workflow.release.coreLaunchCapabilities);
const optionalIntegrations = new Set(workflow.release.optionalNonBlockingIntegrations);
check(coreCapabilities.size === workflow.release.coreLaunchCapabilities.length, "core capabilities must be unique");
check(optionalIntegrations.size === workflow.release.optionalNonBlockingIntegrations.length, "optional integrations must be unique");
check([...coreCapabilities].every((capability) => !optionalIntegrations.has(capability)), "core and optional capability sets must not overlap");
for (const optional of ["ai_intake", "voice_intake", "photo_interpretation", "supplier_updates", "xero"]) {
  check(optionalIntegrations.has(optional), `${optional} must be explicitly non-blocking`);
}

check(workflow.brand.productName === "QuickQuote", "approved product name must be QuickQuote");
check(workflow.brand.logoType === "temporary_text_logo", "the Stage 8 logo must remain a temporary text logo");
check(workflow.brand.descriptor === "Paving & Hardscapes", "approved descriptor must be Paving & Hardscapes");
check(workflow.brand.tagline === "Professional quotes built on site.", "approved tagline must match Norm's wording exactly");
check(workflow.brand.decisionStatus === "approved_brand_copy_with_temporary_text_logo", "brand copy and temporary logo must be recorded as approved");

const expectedDecisionIds = ["product_name", "logo", "online_customer_acceptance"];
check(sameMembers(workflow.decisionGate.map((decision) => decision.id), expectedDecisionIds), "the approval gate must contain Norm's three decisions only");
const decisionById = new Map(workflow.decisionGate.map((decision) => [decision.id, decision]));
for (const decision of workflow.decisionGate) {
  check(decision.owner === "Norm", `${decision.id} must be owned by Norm`);
  check(Boolean(decision.recommendation), `${decision.id} must have a recommendation`);
  check(Boolean(decision.reason), `${decision.id} must have a reason`);
}
check(decisionById.get("product_name")?.status === "approved", "QuickQuote product name must be approved");
check(decisionById.get("product_name")?.approvedBy === "Norm", "QuickQuote approval must be attributed to Norm");
check(decisionById.get("logo")?.status === "approved_temporary", "temporary QuickQuote text logo must be approved");
check(decisionById.get("logo")?.approvedBy === "Norm", "temporary logo approval must be attributed to Norm");
check(decisionById.get("online_customer_acceptance")?.status === "approved", "online acceptance must be approved");
check(decisionById.get("online_customer_acceptance")?.approvedBy === "Norm", "online acceptance approval must be attributed to Norm");
check(decisionById.get("online_customer_acceptance")?.approvedOn === "2026-08-24", "online acceptance approval date must be recorded");
check(decisionById.get("online_customer_acceptance")?.recommendation === "enabled", "online acceptance must be the recommended V1 choice");

check(sameMembers(workflow.statusModel.persistedQuoteStatuses, ["draft", "sent", "accepted", "declined", "void"]), "persisted quote statuses must match the Stage 7 domain");
check(workflow.statusModel.activityEventsNotQuoteStatuses.includes("viewed"), "viewed must be an activity event, not a quote status");
check(workflow.statusModel.activityEventsNotQuoteStatuses.includes("question_received"), "questions must be activity events, not quote statuses");
check(sameMembers(workflow.statusModel.derivedDisplayStates, ["expired"]), "expired must be a derived display state");

const screens = workflow.screens;
const actions = workflow.actions;
check(Array.isArray(screens) && screens.length === 17, "the locked workflow must contain 17 purposeful screens");
check(Array.isArray(actions) && actions.length >= 20, "the locked workflow must contain all real actions");

const screenById = new Map(screens.map((screen) => [screen.id, screen]));
const actionById = new Map(actions.map((action) => [action.id, action]));
check(screenById.size === screens.length, "screen IDs must be unique");
check(actionById.size === actions.length, "action IDs must be unique");

for (const screen of screens) {
  check(["owner", "customer"].includes(screen.actor), `${screen.id} must have a supported actor`);
  check(Boolean(screen.title), `${screen.id} must have a title`);
  check(Boolean(screen.purpose), `${screen.id} must map to a real purpose`);
  check(screen.widthCssPx === 375, `${screen.id} must be designed at 375 CSS pixels`);
  check(Array.isArray(screen.actionIds) && screen.actionIds.length > 0, `${screen.id} must have at least one real action`);
  check(Array.isArray(screen.requiredCapabilities) && screen.requiredCapabilities.length > 0, `${screen.id} must declare its core capabilities`);
  for (const capability of screen.requiredCapabilities) {
    check(coreCapabilities.has(capability), `${screen.id} cannot depend on unfinished optional integration ${capability}`);
    check(!optionalIntegrations.has(capability), `${screen.id} cannot require optional integration ${capability}`);
  }
  for (const actionId of screen.actionIds) {
    check(actionById.has(actionId), `${screen.id} references missing action ${actionId}`);
    check(actionById.get(actionId).screenId === screen.id, `${actionId} must belong to ${screen.id}`);
  }
}

for (const action of actions) {
  check(screenById.has(action.screenId), `${action.id} references missing screen ${action.screenId}`);
  check(screenById.get(action.screenId).actionIds.includes(action.id), `${action.id} must be declared by its screen`);
  check(Boolean(action.label), `${action.id} must have a visible label`);
  check(Boolean(action.outcome), `${action.id} must have a concrete outcome`);
  check(action.nextScreenId === null || screenById.has(action.nextScreenId), `${action.id} has an unresolved next screen`);
}

const calculateAction = actionById.get("confirm-and-calculate");
check(calculateAction.label === "Confirm & Calculate", "contractor calculation action must use the locked label");
check(/pricing-v1/.test(calculateAction.outcome), "calculation outcome must name pricing-v1");
check(/integer-cent/.test(calculateAction.outcome), "calculation outcome must preserve integer-cent money");
check(/without recalculation/.test(actionById.get("send-saved-version").outcome), "send must not recalculate the saved version");
check(/locked/.test(actionById.get("confirm-acceptance").outcome), "acceptance must lock the displayed version");

const expectedPaths = {
  ownerCreateAndSend: ["owner-login", "quote-follow-up"],
  customerAccept: ["customer-quote", "customer-receipt"],
  customerQuestionOrDecline: ["customer-quote", "customer-receipt"],
  ownerFollowUp: ["owner-dashboard", "quote-follow-up"],
};

for (const [pathName, [expectedFirst, expectedLast]] of Object.entries(expectedPaths)) {
  const path = workflow.happyPaths[pathName];
  check(Array.isArray(path) && path.length >= 2, `${pathName} must declare a complete path`);
  check(path[0] === expectedFirst, `${pathName} must start at ${expectedFirst}`);
  check(path.at(-1) === expectedLast, `${pathName} must end at ${expectedLast}`);
  for (const screenId of path) check(screenById.has(screenId), `${pathName} references missing screen ${screenId}`);
  for (let index = 0; index < path.length - 1; index += 1) {
    const from = path[index];
    const to = path[index + 1];
    check(actions.some((action) => action.screenId === from && action.nextScreenId === to), `${pathName} has no action from ${from} to ${to}`);
  }
}

check(/<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/.test(wireframe), "wireframe must set a mobile viewport");
check(/data-prototype-width="375"/.test(wireframe), "wireframe must declare the 375-pixel prototype width");
check(/max-inline-size:\s*375px/.test(wireframe), "phone shell must be capped at 375 pixels");
check(/overflow-x:\s*hidden/.test(wireframe), "wireframe must protect against horizontal scrolling");
check(/min-height:\s*44px/.test(wireframe), "interactive controls must have a 44-pixel minimum height");
check(/no data is saved and no price is calculated here/i.test(wireframe), "prototype must disclose that it does not calculate or save");
check(/quickquote-text-logo\.svg/.test(wireframe), "wireframe must use the QuickQuote temporary text-logo asset");
check(!/(?:src|href)="https?:\/\//i.test(wireframe), "wireframe must be self-contained without external runtime assets");

for (const screen of screens) {
  check(occurrences(wireframe, `data-screen-id="${screen.id}"`) === 1, `wireframe must contain screen ${screen.id} exactly once`);
}
for (const action of actions) {
  check(occurrences(wireframe, `data-action-id="${action.id}"`) >= 1, `wireframe must expose action ${action.id}`);
  if (action.nextScreenId === null) {
    check(new RegExp(`data-action-id="${action.id}"(?![^>]*data-go=)`).test(wireframe), `${action.id} must terminate without an invented route`);
  } else {
    check(new RegExp(`data-action-id="${action.id}"[^>]*data-go="${action.nextScreenId}"`).test(wireframe), `${action.id} must route to ${action.nextScreenId}`);
  }
}
for (const match of wireframe.matchAll(/data-go="([^"]+)"/g)) {
  check(screenById.has(match[1]), `wireframe route ${match[1]} must resolve to a declared screen`);
}

for (const phrase of [
  "mobile web application",
  "Telegram is not a release channel",
  "Confirm & Calculate",
  "integer-cent totals",
  "Editing a calculated version creates a new draft version",
  "QuickQuote — Paving & Hardscapes",
  "Professional quotes built on site.",
  "Stage 9 may now begin",
]) {
  check(specification.includes(phrase), `Stage 8 specification is missing: ${phrase}`);
}

for (const id of ["REL-001", "REL-009", "REL-050", "REL-070", "REL-100", "REL-108", "OPT-003"]) {
  check(checklist.includes(id), `release checklist is missing ${id}`);
}
for (const id of ["REL-007", "REL-008", "REL-009"]) check(checklist.includes(`- [x] \`${id}\``), `${id} must record Norm's approval`);

check(/role="img"/.test(logo), "temporary logo must expose an image role");
check(/QUICKQUOTE/.test(logo), "temporary logo must contain the approved product name");
check(/PAVING &amp; HARDSCAPES/.test(logo), "temporary logo must contain the approved descriptor");
check(/Professional quotes built on site\./.test(logo), "temporary logo must contain the approved tagline");
check(/width="1660" height="760"/.test(wireframeBoard), "wireframe review board must have a stable render size");
check(/each frame is 375 px wide/i.test(wireframeBoard), "wireframe review board must state its exact phone width");
check(occurrences(wireframeBoard, 'width="375" height="667"') === 4, "wireframe review board must contain four exact 375x667 checkpoints");
for (const label of ["Confirm &amp; Calculate", "Internal review", "Respond to quote", "Accept quote", "Ask a question", "Decline quote"]) {
  check(wireframeBoard.includes(label), `wireframe review board is missing ${label}`);
}
check(packageJson.scripts?.["test:product-workflow"] === "node scripts/verify-stage8-product-workflow.mjs", "package must expose the Stage 8 test script");
check(packageJson.scripts?.test?.includes("test:product-workflow"), "the full test suite must include Stage 8");
check(/## Stage 8: product and workflow lock/.test(roadmap), "the roadmap must retain the Stage 8 boundary");

console.log(`Stage 8 product and workflow lock passed ${checks} checks.`);
