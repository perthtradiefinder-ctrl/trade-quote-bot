import { readFile, writeFile } from "node:fs/promises";

// One-time source transformation for the reviewed quote workflow v2.
const path = "src/pages/NewQuotePage.tsx";
let source = await readFile(path, "utf8");

if (source.includes("Full-pack purchase:")) {
  console.log("Quote workflow v2 patch already applied.");
  process.exit(0);
}

function replaceOnce(oldText, newText, label) {
  const index = source.indexOf(oldText);
  if (index < 0) throw new Error(`Patch target not found: ${label}`);
  if (source.indexOf(oldText, index + oldText.length) >= 0) throw new Error(`Patch target is not unique: ${label}`);
  source = source.slice(0, index) + newText + source.slice(index + oldText.length);
}

replaceOnce(
  'import { extractSupplierPriceReference, findApprovedMaterialMatch, formatMaterialQuantity, formatSupplierPriceReference, inferPaverMaterialName, type ApprovedMaterialMatch } from "../features/quotes/material-matching";\n',
  'import { extractSupplierPriceReference, findApprovedMaterialMatch, formatMaterialQuantity, formatSupplierPriceReference, inferPaverMaterialName, type ApprovedMaterialMatch } from "../features/quotes/material-matching";\nimport { MissingMaterialApproval } from "../features/quotes/MissingMaterialApproval";\nimport { buildCustomerScopeDraft } from "../features/quotes/customer-scope";\nimport { calculatePaverPurchasePlan, type MaterialPurchaseRule } from "../features/quotes/paver-purchasing";\nimport { listMaterialPurchaseRules } from "../features/quotes/purchase-rules-data";\n',
  "quote workflow imports",
);

replaceOnce(
  '  const [items, setItems] = useState<PriceBookItem[]>([]);\n',
  '  const [items, setItems] = useState<PriceBookItem[]>([]);\n  const [purchaseRules, setPurchaseRules] = useState<MaterialPurchaseRule[]>([]);\n',
  "purchase rules state",
);

replaceOnce(
  '      listPriceBookItems(business.businessId),\n      loadBusinessPricingContext(business.businessId),\n    ]).then(([nextCustomers, nextJobs, nextItems, context]) => {\n',
  '      listPriceBookItems(business.businessId),\n      loadBusinessPricingContext(business.businessId),\n      listMaterialPurchaseRules(business.businessId),\n    ]).then(([nextCustomers, nextJobs, nextItems, context, nextPurchaseRules]) => {\n',
  "load purchase rules",
);

replaceOnce(
  '      setItems(nextItems);\n      setProfile(context.profile);\n',
  '      setItems(nextItems);\n      setPurchaseRules(nextPurchaseRules);\n      setProfile(context.profile);\n',
  "store purchase rules",
);

replaceOnce(
  '        const paverMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && item.unit_code === "m2"), paverTarget, "paver");\n',
  '        const paverMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && (item.unit_code === "m2" || (item.unit_code === "each" && /paver|pave|flagstone/i.test(item.item_name)))), paverTarget, "paver");\n',
  "intake paver pack matching",
);

replaceOnce(
  '  const pavers = items.filter((item) => item.item_type === "material" && item.unit_code === "m2");\n',
  '  const pavers = items.filter((item) => item.item_type === "material" && (item.unit_code === "m2" || (item.unit_code === "each" && /paver|pave|flagstone/i.test(item.item_name))));\n',
  "paver list includes packs",
);

replaceOnce(
  '  const paverMatch = useMemo(() => findApprovedMaterialMatch(pavers, paverMaterialName, "paver"), [items, paverMaterialName]);\n  const baseMatch = useMemo(() => findApprovedMaterialMatch(baseMaterials, baseMaterialName, "base"), [items, baseMaterialName]);\n',
  '  const paverMatch = useMemo(() => findApprovedMaterialMatch(pavers, paverMaterialName, "paver"), [items, paverMaterialName]);\n  const selectedPaver = itemById.get(paverItemId) ?? null;\n  const paverPurchaseRule = useMemo(() => purchaseRules.find((rule) => rule.item_id === paverItemId && rule.price_book_version_number === selectedPaver?.current_version) ?? null, [purchaseRules, paverItemId, selectedPaver?.current_version]);\n  const paverPurchasePlan = useMemo(() => {\n    if (!quantities || paverSupplyMethod !== "business" || !paverPurchaseRule) return null;\n    return calculatePaverPurchasePlan(quantities.pavingAreaM2, paverPurchaseRule);\n  }, [quantities, paverSupplyMethod, paverPurchaseRule]);\n  const baseMatch = useMemo(() => findApprovedMaterialMatch(baseMaterials, baseMaterialName, "base"), [items, baseMaterialName]);\n',
  "paver purchase plan",
);

replaceOnce(
  '    if (shouldPriceMaterial(paverSupplyMethod)) lines.push(makeLine(paverItemId, quantities.pavingAreaM2, "pavers", settings.default_markup_basis_points));\n',
  '    if (shouldPriceMaterial(paverSupplyMethod)) {\n      const paverItem = itemById.get(paverItemId);\n      if (!paverItem) throw new Error("Select an approved paver price-book item");\n      if (paverItem.unit_code === "each") {\n        if (!paverPurchasePlan) throw new Error("This paver pack item needs an approved full-pack purchasing rule before pricing");\n        lines.push(makeLine(paverItemId, paverPurchasePlan.packs, "pavers", settings.default_markup_basis_points));\n      } else {\n        lines.push(makeLine(paverItemId, quantities.pavingAreaM2, "pavers", settings.default_markup_basis_points));\n      }\n    }\n',
  "pack quantity pricing",
);

replaceOnce(
  '    if (supplierPriceReference) notes.push(`Supplier price reference captured from estimator: ${supplierPriceReference}. Reference only; approved price-book pricing remains authoritative.`);\n',
  '    if (supplierPriceReference) notes.push(`Supplier price reference captured from estimator: ${supplierPriceReference}. Reference only; approved price-book pricing remains authoritative.`);\n    if (paverPurchasePlan) notes.push(`Paver full-pack purchase: measured ${paverPurchasePlan.measuredAreaM2} m²; waste ${(paverPurchasePlan.wasteBasisPoints / 100).toFixed(0)}%; target ${paverPurchasePlan.targetAreaM2} m²; ${paverPurchasePlan.packs} full packs; supplied coverage ${paverPurchasePlan.suppliedAreaM2} m².`);\n',
  "paver purchase audit",
);

replaceOnce(
  '      const result = await calculateQuote(input);\n      if (result.calculationVersion !== "pricing-v2") throw new Error("Pricing engine version mismatch. Quote creation stopped");\n      setCalculation(result);\n      setStep(4);\n',
  '      const result = await calculateQuote(input);\n      if (result.calculationVersion !== "pricing-v2") throw new Error("Pricing engine version mismatch. Quote creation stopped");\n      const scopeDraft = buildCustomerScopeDraft({\n        serviceType,\n        areaM2: quantities?.pavingAreaM2 ?? measurements.areaM2,\n        excavationDepthMm: measurements.excavationDepthMm,\n        baseDepthMm: measurements.baseDepthMm,\n        beddingDepthMm: measurements.beddingDepthMm,\n        edgingM: quantities?.edgingM ?? measurements.edgingM,\n        baseMaterialName,\n        beddingMaterialName,\n        paverMaterialName: selectedPaver?.item_name ?? paverMaterialName,\n        paverWasteBasisPoints: paverPurchaseRule?.waste_basis_points ?? selectedPaver?.default_waste_basis_points ?? settings.default_paver_waste_basis_points,\n        operationalContext,\n      });\n      const genericMessage = `${serviceType} quote for ${selectedJob?.label ?? "this job"}.`;\n      setCustomerMessage((current) => !current.trim() || current.trim() === genericMessage ? scopeDraft.message : current);\n      setAssumptions((current) => current.trim() ? current : scopeDraft.assumptions.join("\\n"));\n      setExclusions((current) => current.trim() ? current : scopeDraft.exclusions.join("\\n"));\n      setCalculation(result);\n      setStep(4);\n',
  "customer scope suggestions",
);

replaceOnce(
  '  const materialsReady = Boolean(\n    quantities\n    && !customerPaverOrder.error\n    && materialRequirementReady({ required: true, supplyMethod: paverSupplyMethod, itemId: paverItemId })\n    && materialRequirementReady({ required: needsRoadbase, supplyMethod: roadbaseSupplyMethod, itemId: roadbaseItemId })\n    && materialRequirementReady({ required: needsBedding, supplyMethod: beddingSupplyMethod, itemId: beddingItemId })\n    && (!needsEdging || Boolean(edgeHaunching && edgeSandItem && edgeCementItem))\n  );\n',
  '  const confirmedMaterialSelectionReady = (match: ApprovedMaterialMatch, itemId: string, supplyMethod: MaterialSupplyMethod, required: boolean) => {\n    if (!materialRequirementReady({ required, supplyMethod, itemId })) return false;\n    if (!required || supplyMethod !== "business") return true;\n    if (/^(pavers?|base material|bedding material)$/i.test(match.target.trim())) return Boolean(itemId);\n    return Boolean(match.itemId && itemId === match.itemId);\n  };\n  const materialsReady = Boolean(\n    quantities\n    && !customerPaverOrder.error\n    && confirmedMaterialSelectionReady(paverMatch, paverItemId, paverSupplyMethod, true)\n    && confirmedMaterialSelectionReady(baseMatch, roadbaseItemId, roadbaseSupplyMethod, needsRoadbase)\n    && confirmedMaterialSelectionReady(beddingMatch, beddingItemId, beddingSupplyMethod, needsBedding)\n    && (!selectedPaver || selectedPaver.unit_code !== "each" || Boolean(paverPurchasePlan))\n    && (!needsEdging || Boolean(edgeHaunching && edgeSandItem && edgeCementItem))\n  );\n',
  "safe material resolution",
);

replaceOnce(
  '<span className="mt-1 block text-xs leading-5 text-slate-500">Price-book waste is applied later by pricing and has not been added here.</span>',
  '<span className="mt-1 block text-xs leading-5 text-slate-500">Paver waste and full-pack rounding are resolved in Materials. Base and bedding order factors are already included in these quantities; no extra bulk waste is added unless explicitly approved in the price book.</span>',
  "quantity confirmation guidance",
);

replaceOnce(
  '          <MaterialSupplyRow label={`Pavers · ${formatMaterialQuantity(quantities.pavingAreaM2)} m²`} supplyMethod={paverSupplyMethod} onSupplyMethodChange={(value) => { setPaverSupplyMethod(value); if (value !== "business") setPaverItemId(""); }} itemId={paverItemId} onItemChange={setPaverItemId} items={pavers} match={paverMatch} supplierReference={supplierPriceReference} />\n',
  '          <MaterialSupplyRow label={`Pavers · ${formatMaterialQuantity(quantities.pavingAreaM2)} m²`} supplyMethod={paverSupplyMethod} onSupplyMethodChange={(value) => { setPaverSupplyMethod(value); if (value !== "business") setPaverItemId(""); }} itemId={paverItemId} onItemChange={setPaverItemId} items={pavers} match={paverMatch} supplierReference={supplierPriceReference} />\n          {paverSupplyMethod === "business" && !paverMatch.itemId && !/^(pavers?)$/i.test(paverMaterialName) ? <MissingMaterialApproval materialName={paverMaterialName} unitCode="m2" defaultWasteBasisPoints={settings?.default_paver_waste_basis_points ?? 500} onAdded={async (itemId) => { if (!business) return; const nextItems = await listPriceBookItems(business.businessId); setItems(nextItems); setPaverItemId(itemId); }} /> : null}\n          {paverPurchasePlan ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-900"><strong>Full-pack purchase:</strong> {paverPurchasePlan.packs} packs · {formatMaterialQuantity(paverPurchasePlan.targetAreaM2)} m² target after {(paverPurchasePlan.wasteBasisPoints / 100).toFixed(0)}% waste · {formatMaterialQuantity(paverPurchasePlan.suppliedAreaM2)} m² supplied coverage. Pricing uses the approved per-pack price-book rate.</div> : selectedPaver?.unit_code === "each" && paverSupplyMethod === "business" ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">This pack-priced paver item is missing its approved full-pack purchasing rule.</div> : null}\n',
  "paver approval and pack summary",
);

replaceOnce(
  '          {needsRoadbase ? <MaterialSupplyRow label={`${baseMaterialName} · ${formatMaterialQuantity(quantities.roadbaseTonnes)} t`} supplyMethod={roadbaseSupplyMethod} onSupplyMethodChange={(value) => { setRoadbaseSupplyMethod(value); if (value !== "business") setRoadbaseItemId(""); }} itemId={roadbaseItemId} onItemChange={setRoadbaseItemId} items={baseMaterials} match={baseMatch} /> : null}\n',
  '          {needsRoadbase ? <><MaterialSupplyRow label={`${baseMaterialName} · ${formatMaterialQuantity(quantities.roadbaseTonnes)} t`} supplyMethod={roadbaseSupplyMethod} onSupplyMethodChange={(value) => { setRoadbaseSupplyMethod(value); if (value !== "business") setRoadbaseItemId(""); }} itemId={roadbaseItemId} onItemChange={setRoadbaseItemId} items={baseMaterials} match={baseMatch} />{roadbaseSupplyMethod === "business" && !baseMatch.itemId && !/^base material$/i.test(baseMaterialName) ? <MissingMaterialApproval materialName={baseMaterialName} unitCode="tonne" defaultWasteBasisPoints={0} onAdded={async (itemId) => { if (!business) return; const nextItems = await listPriceBookItems(business.businessId); setItems(nextItems); setRoadbaseItemId(itemId); }} /> : null}</> : null}\n',
  "base approval",
);

replaceOnce(
  '          {needsBedding ? <MaterialSupplyRow label={`${beddingMaterialName} · ${formatMaterialQuantity(quantities.beddingSandOrderVolumeM3)} m³`} supplyMethod={beddingSupplyMethod} onSupplyMethodChange={(value) => { setBeddingSupplyMethod(value); if (value !== "business") setBeddingItemId(""); }} itemId={beddingItemId} onItemChange={setBeddingItemId} items={bedding} match={beddingMatch} /> : null}\n',
  '          {needsBedding ? <><MaterialSupplyRow label={`${beddingMaterialName} · ${formatMaterialQuantity(quantities.beddingSandOrderVolumeM3)} m³`} supplyMethod={beddingSupplyMethod} onSupplyMethodChange={(value) => { setBeddingSupplyMethod(value); if (value !== "business") setBeddingItemId(""); }} itemId={beddingItemId} onItemChange={setBeddingItemId} items={bedding} match={beddingMatch} />{beddingSupplyMethod === "business" && !beddingMatch.itemId && !/^bedding material$/i.test(beddingMaterialName) ? <MissingMaterialApproval materialName={beddingMaterialName} unitCode="m3" defaultWasteBasisPoints={0} onAdded={async (itemId) => { if (!business) return; const nextItems = await listPriceBookItems(business.businessId); setItems(nextItems); setBeddingItemId(itemId); }} /> : null}</> : null}\n',
  "bedding approval",
);

await writeFile(path, source);
console.log("Applied quote workflow v2 patch.");
