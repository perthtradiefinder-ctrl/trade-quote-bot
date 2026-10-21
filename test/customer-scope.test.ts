import assert from "node:assert/strict";
import test from "node:test";
import { buildCustomerScopeDraft, groupCustomerPricingLines } from "../src/features/quotes/customer-scope.ts";

test("builds customer scope from confirmed paving facts without internal cost language", () => {
  const draft = buildCustomerScopeDraft({ serviceType: "Remove and replace paving", areaM2: "46.38", excavationDepthMm: "100", baseDepthMm: "50", beddingDepthMm: "80", edgingM: "5", baseMaterialName: "Cracker dust", beddingMaterialName: "Yellow sand", paverMaterialName: "Midland Brick Flagstone 60 Charcoal Haz", paverWasteBasisPoints: 500, operationalContext: "Access good for brick barrow.\nSupplier notes 53.00 per sqm including GST, excluding cartage." });
  assert.match(draft.message, /46\.38 m²/);
  assert.match(draft.message, /100 mm/);
  assert.match(draft.message, /cracker dust/i);
  assert.match(draft.message, /yellow sand bedding/i);
  assert.match(draft.message, /Flagstone 60 Charcoal Haz/i);
  assert.match(draft.message, /5% paver waste/i);
  assert.equal(draft.exclusions[0], "Paver supplier cartage is excluded unless added as a separate approved delivery charge.");
  assert.equal(draft.message.includes("casual Level"), false);
});

test("customer pricing groups hide labour and equipment detail while preserving total", () => {
  const groups = groupCustomerPricingLines([
    { item_name: "Flagstone", item_type: "material", line_total_cents_inc_gst: 300000 },
    { item_name: "Skilled landscaper casual loaded", item_type: "labour", line_total_cents_inc_gst: 100000 },
    { item_name: "Plate compactor", item_type: "equipment", line_total_cents_inc_gst: 20000 },
    { item_name: "3m3 skip", item_type: "disposal", line_total_cents_inc_gst: 50000 },
  ]);
  assert.deepEqual(groups.map((group) => group.title), ["Paving works – supply & installation", "Removal & waste disposal"]);
  assert.equal(groups.reduce((sum, group) => sum + group.totalCentsIncGst, 0), 470000);
  assert.equal(groups.some((group) => /casual|compactor/i.test(group.title)), false);
  assert.match(groups[0].description, /approved materials/i);
  assert.match(groups[0].description, /installation labour/i);
  assert.match(groups[0].description, /approved equipment/i);
});

test("quoted works only describes categories actually present in the saved quote", () => {
  const groups = groupCustomerPricingLines([
    { item_name: "Atlas Nuovo Pave 190x190x60mm", item_type: "material", line_total_cents_inc_gst: 71719 },
    { item_name: "Brickies sand for paving bedding", item_type: "material", line_total_cents_inc_gst: 6136 },
    { item_name: "Landscape labourer - casual Level 2 loaded", item_type: "labour", line_total_cents_inc_gst: 43369 },
    { item_name: "Skilled landscaper - casual Level 4 loaded", item_type: "labour", line_total_cents_inc_gst: 47167 },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].title, "Paving works – supply & installation");
  assert.equal(groups[0].totalCentsIncGst, 168391);
  assert.match(groups[0].description, /approved materials and installation labour/i);
  assert.doesNotMatch(groups[0].description, /base|compaction|equipment|haunch/i);
});

test("review scope preserves the separate 38.42/18/25 m² areas", () => {
  const draft = buildCustomerScopeDraft({ serviceType: "Remove and replace paving", areaM2: "38.42", existingPaversRemovalAreaM2: "18", excavationAreaM2: "25", excavationDepthMm: "50", baseDepthMm: "0", beddingDepthMm: "0", edgingM: "0", baseMaterialName: "Base material", beddingMaterialName: "Bedding material", paverMaterialName: "Flagstone 60 Charcoal", paverWasteBasisPoints: 500, operationalContext: "Remove 18 sqm of existing pavers. Remove 50mm of soil from 25 sqm." });
  assert.match(draft.message, /Remove existing paving over approximately 18 m²/);
  assert.match(draft.message, /Excavate and prepare approximately 25 m² to 50 mm depth/);
  assert.match(draft.message, /Flagstone 60 Charcoal to approximately 38\.42 m²/);
  assert.deepEqual(draft.assumptions.slice(0, 3), ["Quoted paving quantities are based on a confirmed measured area of 38.42 m².", "Existing-paver removal is limited to the confirmed 18 m² scope area.", "Excavation is limited to the confirmed 25 m² scope area."]);
});

test("explicit zero removal and excavation areas mean not required instead of full area", () => {
  const draft = buildCustomerScopeDraft({ serviceType: "Remove and replace paving", areaM2: "13.41", existingPaversRemovalAreaM2: "0", excavationAreaM2: "0", excavationDepthMm: "100", baseDepthMm: "0", beddingDepthMm: "40", edgingM: "4", baseMaterialName: "Base material", beddingMaterialName: "Brickies sand", paverMaterialName: "Atlas Nuovo Pave 190x190x60mm", paverWasteBasisPoints: 500, operationalContext: "No existing paver removal. No excavation. Access good for brick barrow." });
  assert.doesNotMatch(draft.message, /Remove existing paving/i);
  assert.doesNotMatch(draft.message, /Excavate and prepare/i);
  assert.match(draft.message, /40 mm of brickies sand bedding/i);
  assert.match(draft.message, /13\.41 m²/);
});

test("real Nuovo job does not duplicate bedding and preserves confirmed main/border colours", () => {
  const draft = buildCustomerScopeDraft({
    serviceType: "New paving installation",
    areaM2: "13.41",
    existingPaversRemovalAreaM2: "0",
    excavationAreaM2: "0",
    excavationDepthMm: "0",
    baseDepthMm: "0",
    beddingDepthMm: "40",
    edgingM: "4",
    baseMaterialName: "Base material",
    beddingMaterialName: "Brickies sand for paving bedding",
    paverMaterialName: "Atlas Nuovo Pave 190x190x60mm",
    paverWasteBasisPoints: 500,
    operationalContext: "Access good for brick barrow. Main paving colour Charcoal; Limestone border, 1 course; 1 course inset.",
  });
  assert.match(draft.message, /40 mm of brickies sand for paving bedding\./i);
  assert.doesNotMatch(draft.message, /bedding bedding/i);
  assert.match(draft.message, /Charcoal main field/i);
  assert.match(draft.message, /Limestone border/i);
  assert.match(draft.message, /1 course inset/i);
});

test("voice intake phrasing preserves Limestone border colour and one-course inset position", () => {
  const draft = buildCustomerScopeDraft({
    serviceType: "New paving installation",
    areaM2: "13.41",
    existingPaversRemovalAreaM2: "0",
    excavationAreaM2: "0",
    excavationDepthMm: "0",
    baseDepthMm: "0",
    beddingDepthMm: "40",
    edgingM: "4",
    baseMaterialName: "Base material",
    beddingMaterialName: "Brickies sand for paving bedding",
    paverMaterialName: "Atlas Nuovo Pave 190x190x60mm",
    paverWasteBasisPoints: 500,
    operationalContext: "Access suitable for a brick barrow. Atlas Nuovo Pave 190 × 190 × 60 mm pavers. Main paving field: Charcoal, approximately 9.59 m². Feature border: Limestone, one course wide and positioned one course in from the outside perimeter; confirmed border run 20.1 m and approximately 3.82 m².",
  });
  assert.match(draft.message, /Charcoal main field/i);
  assert.match(draft.message, /Limestone border/i);
  assert.match(draft.message, /1-course/i);
  assert.match(draft.message, /1 course inset/i);
  assert.doesNotMatch(draft.message, /Feature border/i);
});

test("exact UAT intake preserves confirmed Herringbone laying pattern in customer output", () => {
  const draft = buildCustomerScopeDraft({
    serviceType: "New paving installation",
    areaM2: "13.41",
    existingPaversRemovalAreaM2: "0",
    excavationAreaM2: "0",
    excavationDepthMm: "0",
    baseDepthMm: "0",
    beddingDepthMm: "40",
    edgingM: "4",
    baseMaterialName: "Base material",
    beddingMaterialName: "Brickies sand for paving bedding",
    paverMaterialName: "Atlas Nuovo Pave 190x190x60mm",
    paverWasteBasisPoints: 500,
    operationalContext: "Access suitable for a brick barrow. Atlas Nuovo Pave 190 × 190 × 60 mm pavers. Main field charcoal, approximately 9.59 m². Feature border limestone, one course wide and one course in from the outside perimeter; confirmed border run 20.1 m and approximately 3.82 m². Herringbone laying pattern confirmed. Bedding: Brickies sand. Haunch: Brickies sand and grey cement. Paver product: Atlas Nuovo Pave 190x190x60mm. Bedding: Brickies sand for paving bedding. No existing paving removal required.",
  });
  assert.match(draft.message, /Charcoal main field/i);
  assert.match(draft.message, /Limestone border/i);
  assert.match(draft.message, /1-course/i);
  assert.match(draft.message, /1 course inset/i);
  assert.match(draft.message, /Confirmed laying pattern: Herringbone\./i);
});


test("combined supply-and-install material line is described as installed paving works", () => {
  const groups = groupCustomerPricingLines([{ item_name: "TEST ONLY - Paving supply and install", item_type: "material", line_total_cents_inc_gst: 495000 }]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].totalCentsIncGst, 495000);
  assert.match(groups[0].title, /supply & installation/i);
  assert.doesNotMatch(groups[0].title, /^Paving materials$/);
});
