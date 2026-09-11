import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Card, EmptyState, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { audStringToCents, basisPointsToPercentInput, centsToAudInput, getPriceBookItemForEdit, parseMatchAliases, percentStringToBasisPoints, upsertPriceBookItem } from "../lib/price-book";

const ITEM_TYPES = ["material", "labour", "equipment", "subcontractor", "disposal", "fee"] as const;
const UNITS = ["each", "m", "m2", "m3", "kg", "tonne", "hour", "day", "fixed"] as const;

export function PriceBookItemFormPage() {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const { business } = useBusiness();
  const canManage = business?.role === "owner" || business?.role === "admin";
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [description, setDescription] = useState("");
  const [itemType, setItemType] = useState<(typeof ITEM_TYPES)[number]>("material");
  const [unitCode, setUnitCode] = useState<(typeof UNITS)[number]>("each");
  const [cost, setCost] = useState("");
  const [sell, setSell] = useState("");
  const [waste, setWaste] = useState("0");
  const [gstApplicable, setGstApplicable] = useState(true);
  const [supplierName, setSupplierName] = useState("");
  const [supplierSku, setSupplierSku] = useState("");
  const [matchAliases, setMatchAliases] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(Boolean(itemId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business || !itemId || !canManage) return;
    setLoading(true);
    setError(null);
    void getPriceBookItemForEdit(business.businessId, itemId).then((item) => {
      setItemCode(item.item_code);
      setItemName(item.item_name);
      setDescription(item.description ?? "");
      setItemType(item.item_type);
      setUnitCode(item.unit_code);
      setCost(centsToAudInput(item.unit_cost_cents_ex_gst));
      setSell(centsToAudInput(item.unit_sell_cents_ex_gst));
      setWaste(basisPointsToPercentInput(item.default_waste_basis_points));
      setGstApplicable(item.gst_applicable);
      setSupplierName(item.supplier_name ?? "");
      setSupplierSku(item.supplier_sku ?? "");
      setMatchAliases(item.match_aliases.join("\n"));
      setIsActive(item.is_active);
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Item failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId, itemId, canManage]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!business || !canManage) return;
    setSaving(true);
    setError(null);
    try {
      const unitCostCentsExGst = audStringToCents(cost);
      const unitSellCentsExGst = sell.trim() ? audStringToCents(sell) : null;
      const defaultWasteBasisPoints = percentStringToBasisPoints(waste);
      await upsertPriceBookItem(business.businessId, {
        itemId,
        itemCode: itemCode.trim(),
        itemName: itemName.trim(),
        description: description.trim() || undefined,
        itemType,
        unitCode,
        unitCostCentsExGst,
        unitSellCentsExGst,
        gstApplicable,
        defaultWasteBasisPoints,
        supplierName: supplierName.trim() || undefined,
        supplierSku: supplierSku.trim() || undefined,
        matchAliases: parseMatchAliases(matchAliases),
        isActive,
      });
      navigate("/price-book", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Price-book item could not be saved");
    } finally {
      setSaving(false);
    }
  }

  if (!canManage) {
    return <Page><PageHeader title="Price Book" description="Approved rates are manager-controlled." /><EmptyState title="Manager access required" body="Only a business owner or admin can add or change price-book items." /><Button className="mt-4 w-full" variant="secondary" onClick={() => navigate("/price-book", { replace: true })}>Back to price book</Button></Page>;
  }

  return (
    <Page>
      <PageHeader title={itemId ? "Edit price-book item" : "New price-book item"} description={itemId ? "Saving creates a new immutable price-book version. Existing quote snapshots remain unchanged." : "Enter an approved business rate. QuickQuote will never invent this price."} />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : (
        <form className="space-y-4" onSubmit={submit}>
          <Card className="space-y-4">
            <div className="grid grid-cols-2 gap-3"><Field label="Item code"><Input value={itemCode} onChange={(event) => setItemCode(event.target.value.toUpperCase())} maxLength={40} required /></Field><Field label="Type"><Select value={itemType} onChange={(event) => setItemType(event.target.value as (typeof ITEM_TYPES)[number])}>{ITEM_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}</Select></Field></div>
            <Field label="Item name"><Input value={itemName} onChange={(event) => setItemName(event.target.value)} minLength={2} maxLength={160} required /></Field>
            <Field label="Description"><Textarea value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
            <Field label="Unit"><Select value={unitCode} onChange={(event) => setUnitCode(event.target.value as (typeof UNITS)[number])}>{UNITS.map((value) => <option key={value} value={value}>{value}</option>)}</Select></Field>
          </Card>
          <Card className="space-y-4">
            <div><h2 className="font-semibold text-slate-950">Matching words</h2><p className="mt-1 text-xs leading-5 text-slate-500">Optional business-approved aliases used only to identify this item from job wording. One per line or comma-separated. They never set price or quantity.</p></div>
            <Field label="Related words / aliases" hint="Example: brickies sand, bedding sand, paving sand"><Textarea value={matchAliases} onChange={(event) => setMatchAliases(event.target.value)} /></Field>
          </Card>
          <Card className="space-y-4">
            <div><h2 className="font-semibold text-slate-950">Approved pricing</h2><p className="mt-1 text-xs leading-5 text-slate-500">Amounts are entered ex GST and converted to integer cents without floating-point arithmetic.</p></div>
            <Field label="Cost price ex GST (AUD)"><Input inputMode="decimal" placeholder="0.00" value={cost} onChange={(event) => setCost(event.target.value)} required /></Field>
            <Field label="Fixed sell price ex GST (AUD)" hint="Leave blank for cost + business markup."><Input inputMode="decimal" placeholder="Optional" value={sell} onChange={(event) => setSell(event.target.value)} /></Field>
            <Field label="Waste %"><Input inputMode="decimal" value={waste} onChange={(event) => setWaste(event.target.value)} required /></Field>
            <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm"><input type="checkbox" checked={gstApplicable} onChange={(event) => setGstApplicable(event.target.checked)} /> GST applicable</label>
          </Card>
          <Card className="space-y-4"><Field label="Supplier"><Input value={supplierName} onChange={(event) => setSupplierName(event.target.value)} /></Field><Field label="Supplier SKU"><Input value={supplierSku} onChange={(event) => setSupplierSku(event.target.value)} /></Field>{itemId ? <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> Active item</label> : null}</Card>
          <div className="flex gap-2"><Button type="button" variant="secondary" className="flex-1" onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" className="flex-1" disabled={saving || itemName.trim().length < 2 || !itemCode.trim() || !cost.trim()}>{saving ? "Saving…" : itemId ? "Save new version" : "Add item"}</Button></div>
        </form>
      )}
    </Page>
  );
}
