import { readFile, writeFile } from "node:fs/promises";

const path = "src/pages/NewQuotePage.tsx";
let source = await readFile(path, "utf8");

if (source.includes("Matched approved item automatically")) {
  console.log("Material smart matching patch already applied.");
  process.exit(0);
}

function replaceOnce(oldText, newText, label) {
  const index = source.indexOf(oldText);
  if (index < 0) throw new Error(`Patch target not found: ${label}`);
  if (source.indexOf(oldText, index + oldText.length) >= 0) throw new Error(`Patch target is not unique: ${label}`);
  source = source.slice(0, index) + newText + source.slice(index + oldText.length);
}

replaceOnce(
  'import { inferExplicitWastePercent, inferPaverSupplyMethod, materialRequirementReady, materialSupplyLabel, percentToBasisPoints, shouldPriceMaterial, type MaterialSupplyMethod } from "../features/quotes/materials";\n',
  'import { inferExplicitWastePercent, inferPaverSupplyMethod, materialRequirementReady, materialSupplyLabel, percentToBasisPoints, shouldPriceMaterial, type MaterialSupplyMethod } from "../features/quotes/materials";\nimport { extractSupplierPriceReference, findApprovedMaterialMatch, formatMaterialQuantity, formatSupplierPriceReference, inferPaverMaterialName, type ApprovedMaterialMatch } from "../features/quotes/material-matching";\n',
  "material matching import",
);

const materialRowStart = source.indexOf("function MaterialSupplyRow(");
const workRowStart = source.indexOf("function WorkCostRow(", materialRowStart);
if (materialRowStart < 0 || workRowStart < 0) throw new Error("MaterialSupplyRow section was not found");
const materialRowReplacement = `function MaterialSupplyRow({ label, supplyMethod, onSupplyMethodChange, itemId, onItemChange, items, match, supplierReference }: {
  label: string;
  supplyMethod: MaterialSupplyMethod;
  onSupplyMethodChange: (value: MaterialSupplyMethod) => void;
  itemId: string;
  onItemChange: (value: string) => void;
  items: PriceBookItem[];
  match?: ApprovedMaterialMatch;
  supplierReference?: string | null;
}) {
  const selected = items.find((item) => item.id === itemId);
  const approvedRate = selected ? \`$\${(selected.unit_cost_cents_ex_gst / 100).toFixed(2)} ex GST / \${selected.unit_code}\` : null;
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="text-sm font-semibold text-slate-950">{label}</div>
      <Field label="Supply method">
        <Select value={supplyMethod} onChange={(event) => onSupplyMethodChange(event.target.value as MaterialSupplyMethod)}>
          <option value="business">Business supplied</option>
          <option value="customer">Customer supplied</option>
          <option value="included">Included / no separate material charge</option>
          <option value="not_required">Excluded / not required</option>
        </Select>
      </Field>
      {supplyMethod === "business" ? (
        <>
          {match?.itemId && itemId === match.itemId ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-800"><strong>Matched approved item automatically:</strong> {match.matchedName}. You can change it before pricing.</div> : null}
          {!itemId && match && !match.itemId ? <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"><strong>No safe approved match for “{match.target}”.</strong>{match.closestName ? <> Closest approved item: <strong>{match.closestName}</strong>. Review it before selecting.</> : <> Add or review the material in the Price Book before pricing.</>}</div> : null}
          {supplierReference ? <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-900"><strong>Supplier reference captured:</strong> {supplierReference}. This does not replace the approved price-book rate.</div> : null}
          <ItemSelect label="Approved price-book item" value={itemId} onChange={onItemChange} items={items} required />
          {selected ? <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600"><strong className="text-slate-900">Approved rate:</strong> {approvedRate}{selected.supplier_name ? \` · \${selected.supplier_name}\` : ""}. Pricing still uses the approved item version.</div> : null}
        </>
      ) : (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
          <strong className="text-slate-900">{materialSupplyLabel(supplyMethod)}.</strong> The measured quantity is retained for audit, but no material supply price is added.
        </div>
      )}
    </div>
  );
}

`;
source = source.slice(0, materialRowStart) + materialRowReplacement + source.slice(workRowStart);

replaceOnce(
  '        const inferredWaste = inferExplicitWastePercent(intakeContext);\n        if (inferredWaste) setPaverWastePercent(inferredWaste);\n        setCustomerMessage(`${nextService} quote for ${requestedJob.label}.`);',
  '        const inferredWaste = inferExplicitWastePercent(intakeContext);\n        if (inferredWaste) setPaverWastePercent(inferredWaste);\n\n        // Safe material matching can choose only an already-approved price-book item.\n        // Ambiguous matches remain blank for estimator review.\n        const paverTarget = inferPaverMaterialName(intakeContext);\n        const baseTarget = inferMaterialName(intakeContext, "base");\n        const beddingTarget = inferMaterialName(intakeContext, "bedding");\n        const paverMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && item.unit_code === "m2"), paverTarget, "paver");\n        const baseMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && item.unit_code === "tonne"), baseTarget, "base");\n        const beddingMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && item.unit_code === "m3"), beddingTarget, "bedding");\n        if (paverMatch.itemId) setPaverItemId(paverMatch.itemId);\n        if (baseMatch.itemId) setRoadbaseItemId(baseMatch.itemId);\n        if (beddingMatch.itemId) setBeddingItemId(beddingMatch.itemId);\n\n        setCustomerMessage(`${nextService} quote for ${requestedJob.label}.`);',
  "intake material auto-match",
);

replaceOnce(
  '  const baseMaterialName = inferMaterialName(operationalContext, "base");\n  const beddingMaterialName = inferMaterialName(operationalContext, "bedding");\n',
  '  const baseMaterialName = inferMaterialName(operationalContext, "base");\n  const beddingMaterialName = inferMaterialName(operationalContext, "bedding");\n  const paverMaterialName = inferPaverMaterialName(operationalContext);\n  const paverMatch = useMemo(() => findApprovedMaterialMatch(pavers, paverMaterialName, "paver"), [items, paverMaterialName]);\n  const baseMatch = useMemo(() => findApprovedMaterialMatch(baseMaterials, baseMaterialName, "base"), [items, baseMaterialName]);\n  const beddingMatch = useMemo(() => findApprovedMaterialMatch(bedding, beddingMaterialName, "bedding"), [items, beddingMaterialName]);\n  const edgingMatch = useMemo(() => findApprovedMaterialMatch(edging, "Edging", "edging"), [items]);\n  const supplierPriceReference = useMemo(() => formatSupplierPriceReference(extractSupplierPriceReference(operationalContext)), [operationalContext]);\n',
  "material match view models",
);

replaceOnce(
  '    const notes: string[] = [];\n    if (!shouldPriceMaterial(paverSupplyMethod)) {',
  '    const notes: string[] = [];\n    if (supplierPriceReference) notes.push(`Supplier price reference captured from estimator: ${supplierPriceReference}. Reference only; approved price-book pricing remains authoritative.`);\n    if (!shouldPriceMaterial(paverSupplyMethod)) {',
  "supplier price audit note",
);

replaceOnce(
  '[baseMaterialName, `${quantities.roadbaseTonnes} t`],[beddingMaterialName, `${quantities.beddingSandOrderVolumeM3} m³`]',
  '[baseMaterialName, `${formatMaterialQuantity(quantities.roadbaseTonnes)} t`],[beddingMaterialName, `${formatMaterialQuantity(quantities.beddingSandOrderVolumeM3)} m³`]',
  "calculated quantity display precision",
);

replaceOnce(
  '<MaterialSupplyRow label={`Pavers · ${quantities.pavingAreaM2} m²`} supplyMethod={paverSupplyMethod} onSupplyMethodChange={(value) => { setPaverSupplyMethod(value); if (value !== "business") setPaverItemId(""); }} itemId={paverItemId} onItemChange={setPaverItemId} items={pavers} />',
  '<MaterialSupplyRow label={`Pavers · ${formatMaterialQuantity(quantities.pavingAreaM2)} m²`} supplyMethod={paverSupplyMethod} onSupplyMethodChange={(value) => { setPaverSupplyMethod(value); if (value !== "business") setPaverItemId(""); }} itemId={paverItemId} onItemChange={setPaverItemId} items={pavers} match={paverMatch} supplierReference={supplierPriceReference} />',
  "paver material row",
);

replaceOnce(
  '<MaterialSupplyRow label={`${baseMaterialName} · ${quantities.roadbaseTonnes} t`} supplyMethod={roadbaseSupplyMethod} onSupplyMethodChange={(value) => { setRoadbaseSupplyMethod(value); if (value !== "business") setRoadbaseItemId(""); }} itemId={roadbaseItemId} onItemChange={setRoadbaseItemId} items={baseMaterials} />',
  '<MaterialSupplyRow label={`${baseMaterialName} · ${formatMaterialQuantity(quantities.roadbaseTonnes)} t`} supplyMethod={roadbaseSupplyMethod} onSupplyMethodChange={(value) => { setRoadbaseSupplyMethod(value); if (value !== "business") setRoadbaseItemId(""); }} itemId={roadbaseItemId} onItemChange={setRoadbaseItemId} items={baseMaterials} match={baseMatch} />',
  "base material row",
);

replaceOnce(
  '<MaterialSupplyRow label={`${beddingMaterialName} · ${quantities.beddingSandOrderVolumeM3} m³`} supplyMethod={beddingSupplyMethod} onSupplyMethodChange={(value) => { setBeddingSupplyMethod(value); if (value !== "business") setBeddingItemId(""); }} itemId={beddingItemId} onItemChange={setBeddingItemId} items={bedding} />',
  '<MaterialSupplyRow label={`${beddingMaterialName} · ${formatMaterialQuantity(quantities.beddingSandOrderVolumeM3)} m³`} supplyMethod={beddingSupplyMethod} onSupplyMethodChange={(value) => { setBeddingSupplyMethod(value); if (value !== "business") setBeddingItemId(""); }} itemId={beddingItemId} onItemChange={setBeddingItemId} items={bedding} match={beddingMatch} />',
  "bedding material row",
);

replaceOnce(
  '<MaterialSupplyRow label={`Edging · ${quantities.edgingM} m`} supplyMethod={edgingSupplyMethod} onSupplyMethodChange={(value) => { setEdgingSupplyMethod(value); if (value !== "business") setEdgingItemId(""); }} itemId={edgingItemId} onItemChange={setEdgingItemId} items={edging} />',
  '<MaterialSupplyRow label={`Edging · ${formatMaterialQuantity(quantities.edgingM)} m`} supplyMethod={edgingSupplyMethod} onSupplyMethodChange={(value) => { setEdgingSupplyMethod(value); if (value !== "business") setEdgingItemId(""); }} itemId={edgingItemId} onItemChange={setEdgingItemId} items={edging} match={edgingMatch} />',
  "edging material row",
);

await writeFile(path, source);
console.log("Applied smart material matching and display precision patch.");
