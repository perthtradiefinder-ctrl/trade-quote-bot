import { useEffect, useMemo, useState } from "react";
import { Button, Field, Input } from "../../components/ui";
import { useBusiness } from "../business/BusinessProvider";
import { audStringToCents, upsertPriceBookItem } from "../../lib/price-book";

const ITEM_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,39}$/;

function suggestedCode(name: string): string {
  const slug = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "MATERIAL";
  return `MAT-${slug}`.slice(0, 40).replace(/-+$/g, "");
}

export function MissingMaterialApproval({ materialName, unitCode, defaultWasteBasisPoints, suggestedCostExGst, suggestedSupplier, onAdded }: {
  materialName: string;
  unitCode: "each" | "m" | "m2" | "m3" | "kg" | "tonne" | "hour" | "day" | "fixed";
  defaultWasteBasisPoints: number;
  suggestedCostExGst?: string;
  suggestedSupplier?: string;
  onAdded: (itemId: string) => Promise<void> | void;
}) {
  const { business } = useBusiness();
  const canManage = business?.role === "owner" || business?.role === "admin";
  const [open, setOpen] = useState(false);
  const [itemCode, setItemCode] = useState(() => suggestedCode(materialName));
  const [cost, setCost] = useState(suggestedCostExGst ?? "");
  const [supplier, setSupplier] = useState(suggestedSupplier ?? "");
  const [reviewed, setReviewed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasteText = useMemo(() => `${(defaultWasteBasisPoints / 100).toFixed(2).replace(/\.00$/, "")}%`, [defaultWasteBasisPoints]);
  const normalizedCode = itemCode.trim().toUpperCase();
  const codeValid = ITEM_CODE_PATTERN.test(normalizedCode);

  useEffect(() => { setItemCode(suggestedCode(materialName)); setCost(suggestedCostExGst ?? ""); setSupplier(suggestedSupplier ?? ""); setReviewed(false); setError(null); }, [materialName, suggestedCostExGst, suggestedSupplier]);

  if (!canManage) return <div className="text-xs leading-5 text-amber-900">A business owner or admin must review and add this material to the approved price book.</div>;
  if (!open) return <Button type="button" variant="secondary" className="w-full" onClick={() => setOpen(true)}>Review &amp; add “{materialName}” to price book</Button>;

  async function approve() {
    if (!business || !reviewed || !codeValid) return;
    setSaving(true); setError(null);
    try {
      const itemId = await upsertPriceBookItem(business.businessId, { itemCode: normalizedCode, itemName: materialName.trim(), description: "Added from a reviewed quote material requirement. Rate approved by estimator before quote pricing.", itemType: "material", unitCode, unitCostCentsExGst: audStringToCents(cost), unitSellCentsExGst: null, gstApplicable: true, defaultWasteBasisPoints, supplierName: supplier.trim() || undefined, matchAliases: [], isActive: true });
      await onAdded(itemId); setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Material could not be added"); }
    finally { setSaving(false); }
  }

  return <div className="space-y-3 rounded-lg border border-amber-300 bg-white p-3">
    <div className="text-xs font-semibold text-slate-900">Approve new price-book material</div>
    <div className="text-xs leading-5 text-slate-600">QuickQuote has identified the material name and unit only. You must review the financial rate. Waste for this item will be <strong>{wasteText}</strong>.</div>
    <Field label="Item code"><Input value={itemCode} onChange={(event) => setItemCode(event.target.value.toUpperCase())} required /></Field>
    {!codeValid ? <div className="text-xs font-semibold text-red-700">Use 3–40 characters: A–Z, 0–9 and hyphens only.</div> : null}
    <Field label={`Approved cost ex GST · ${unitCode}`}><Input inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="0.00" required /></Field>
    <Field label="Supplier (optional)"><Input value={supplier} onChange={(event) => setSupplier(event.target.value)} /></Field>
    <label className="flex items-start gap-2 text-xs leading-5 text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} /><span>I reviewed this material, unit and cost and approve it for this business price book.</span></label>
    {error ? <div className="text-xs font-semibold text-red-700">{error}</div> : null}
    <div className="flex gap-2"><Button type="button" variant="secondary" className="flex-1" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button type="button" className="flex-1" onClick={() => void approve()} disabled={saving || !reviewed || !cost.trim() || !codeValid}>{saving ? "Adding…" : "Approve & add"}</Button></div>
  </div>;
}
