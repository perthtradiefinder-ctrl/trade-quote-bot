import { readFile, writeFile } from "node:fs/promises";

function replaceOnce(source, oldText, newText, label) {
  const index = source.indexOf(oldText);
  if (index < 0) throw new Error(`Patch target not found: ${label}`);
  if (source.indexOf(oldText, index + oldText.length) >= 0) throw new Error(`Patch target not unique: ${label}`);
  return source.slice(0, index) + newText + source.slice(index + oldText.length);
}

// data.ts: load the business-approved paving/edging rules.
{
  const path = "src/lib/data.ts";
  let source = await readFile(path, "utf8");
  if (!source.includes("default_paver_waste_basis_points")) {
    source = replaceOnce(source,
      '.select("business_id, default_markup_basis_points, material_deposit_basis_points, base_order_factor_basis_points, base_loose_density_t_per_m3, bedding_order_factor_basis_points")',
      '.select("business_id, default_markup_basis_points, material_deposit_basis_points, base_order_factor_basis_points, base_loose_density_t_per_m3, bedding_order_factor_basis_points, default_paver_waste_basis_points, edging_sand_shovels_per_10m, edging_shovel_litres, edging_cement_bags_per_10m, edging_cement_bag_kg")',
      "pricing settings select",
    );
    source = replaceOnce(source,
      '    bedding_order_factor_basis_points: 11000,\n  };',
      '    bedding_order_factor_basis_points: 11000,\n    default_paver_waste_basis_points: 500,\n    edging_sand_shovels_per_10m: 16,\n    edging_shovel_litres: 6,\n    edging_cement_bags_per_10m: 1,\n    edging_cement_bag_kg: 20,\n  };',
      "pricing settings fallback",
    );
    source = replaceOnce(source,
      '      base_loose_density_t_per_m3: Number(rawSettings.base_loose_density_t_per_m3),\n    } as PricingSettings,',
      '      base_loose_density_t_per_m3: Number(rawSettings.base_loose_density_t_per_m3),\n      edging_sand_shovels_per_10m: Number(rawSettings.edging_sand_shovels_per_10m),\n      edging_shovel_litres: Number(rawSettings.edging_shovel_litres),\n      edging_cement_bags_per_10m: Number(rawSettings.edging_cement_bags_per_10m),\n      edging_cement_bag_kg: Number(rawSettings.edging_cement_bag_kg),\n    } as PricingSettings,',
      "pricing settings numeric conversion",
    );
    await writeFile(path, source);
  }
}

// NewQuotePage.tsx: treat edging as deterministic sand/cement haunching, not a generic material.
{
  const path = "src/pages/NewQuotePage.tsx";
  let source = await readFile(path, "utf8");
  if (!source.includes("Edge haunching recipe")) {
    source = replaceOnce(source,
      'import { calculatePavingQuantities, calculateQuantityWithWasteBasisPoints, type PavingQuantityResult } from "../../lib/quantities/paving";\n',
      'import { calculatePavingQuantities, calculateQuantityWithWasteBasisPoints, type PavingQuantityResult } from "../../lib/quantities/paving";\nimport { calculateEdgingHaunchingQuantities } from "../../lib/quantities/edging";\n',
      "edging calculator import",
    );

    source = replaceOnce(source,
      '  const edging = items.filter((item) => item.item_type === "material" && item.unit_code === "m");\n',
      '  const edgeSandItem = items.find((item) => item.item_code === "PAV-EDGE-SAND-01") ?? null;\n  const edgeCementItem = items.find((item) => item.item_code === "PAV-EDGE-CEM-01") ?? null;\n',
      "edge material lookups",
    );

    source = replaceOnce(source,
      '  const edgingMatch = useMemo(() => findApprovedMaterialMatch(edging, "Edging", "edging"), [items]);\n  const supplierPriceReference',
      '  const edgeHaunching = useMemo(() => {\n    if (!quantities || !settings || !isPositive(quantities.edgingM)) return null;\n    return calculateEdgingHaunchingQuantities(quantities.edgingM, {\n      sandShovelsPer10m: String(settings.edging_sand_shovels_per_10m),\n      shovelLitres: String(settings.edging_shovel_litres),\n      cementBagsPer10m: String(settings.edging_cement_bags_per_10m),\n      cementBagKg: String(settings.edging_cement_bag_kg),\n    });\n  }, [quantities, settings]);\n  const supplierPriceReference',
      "edge haunching view model",
    );

    source = replaceOnce(source,
      '    if (isPositive(quantities.edgingM) && shouldPriceMaterial(edgingSupplyMethod)) lines.push(makeLine(edgingItemId, quantities.edgingM, "edging", settings.default_markup_basis_points));\n',
      '    if (edgeHaunching) {\n      if (!edgeSandItem || !edgeCementItem) throw new Error("Approved edge-haunching sand and cement items are required before pricing");\n      lines.push(makeLine(edgeSandItem.id, edgeHaunching.brickiesSandM3, "edge-haunching-sand", settings.default_markup_basis_points));\n      lines.push(makeLine(edgeCementItem.id, edgeHaunching.cementBags, "edge-haunching-cement", settings.default_markup_basis_points));\n    }\n',
      "edge pricing lines",
    );

    source = replaceOnce(source,
      '    if (isPositive(quantities.edgingM) && !shouldPriceMaterial(edgingSupplyMethod)) notes.push(`Edging: ${materialSupplyLabel(edgingSupplyMethod)}; ${quantities.edgingM} m; no QuickQuote material supply charge.`);\n',
      '    if (edgeHaunching) notes.push(`Edge haunching recipe: ${edgeHaunching.edgingM} m => ${edgeHaunching.brickiesSandShovels} shovels / ${edgeHaunching.brickiesSandLitres} L (${edgeHaunching.brickiesSandM3} m³) brickies sand + ${edgeHaunching.cementBags} x ${settings?.edging_cement_bag_kg ?? 20}kg grey cement bags (${edgeHaunching.cementKg} kg consumed).`);\n',
      "edge audit note",
    );

    source = replaceOnce(source,
      '    && materialRequirementReady({ required: needsEdging, supplyMethod: edgingSupplyMethod, itemId: edgingItemId })\n',
      '    && (!needsEdging || Boolean(edgeHaunching && edgeSandItem && edgeCementItem))\n',
      "edge readiness",
    );

    source = replaceOnce(source,
      '          {needsEdging ? <MaterialSupplyRow label={`Edging · ${formatMaterialQuantity(quantities.edgingM)} m`} supplyMethod={edgingSupplyMethod} onSupplyMethodChange={(value) => { setEdgingSupplyMethod(value); if (value !== "business") setEdgingItemId(""); }} itemId={edgingItemId} onItemChange={setEdgingItemId} items={edging} match={edgingMatch} /> : null}\n',
      '          {needsEdging && edgeHaunching ? <div className="space-y-3 rounded-xl border border-slate-200 p-3"><div className="text-sm font-semibold text-slate-950">Edge haunching · {formatMaterialQuantity(edgeHaunching.edgingM)} m</div><div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700"><strong>Edge haunching recipe:</strong> {formatMaterialQuantity(edgeHaunching.brickiesSandShovels)} shovels × {settings?.edging_shovel_litres ?? 6} L = <strong>{formatMaterialQuantity(edgeHaunching.brickiesSandM3, 3)} m³ brickies sand</strong> + <strong>{formatMaterialQuantity(edgeHaunching.cementBags)} × {settings?.edging_cement_bag_kg ?? 20} kg grey cement bag</strong>. Calculated from the saved business recipe; no extra edging waste is added.</div>{edgeSandItem && edgeCementItem ? <div className="space-y-2 text-xs text-slate-600"><div><strong className="text-slate-900">Sand:</strong> {edgeSandItem.item_name} · ${(edgeSandItem.unit_cost_cents_ex_gst / 100).toFixed(2)} ex GST / m³</div><div><strong className="text-slate-900">Cement:</strong> {edgeCementItem.item_name} · ${(edgeCementItem.unit_cost_cents_ex_gst / 100).toFixed(2)} ex GST / bag</div></div> : <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Approved edge-haunching sand/cement price-book items are missing.</div>}</div> : null}\n',
      "edge material UI",
    );

    source = source.replace('  const [edgingSupplyMethod, setEdgingSupplyMethod] = useState<MaterialSupplyMethod>("business");\n', '');
    source = source.replace('  const [edgingItemId, setEdgingItemId] = useState("");\n', '');

    await writeFile(path, source);
  }
}

console.log("Applied deterministic edge-haunching integration patch.");
