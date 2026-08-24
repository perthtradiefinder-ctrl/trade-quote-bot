import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { calculatePavingQuantities, type PavingQuantityResult } from "../../lib/quantities/paving";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { addDaysIso, buildPricingInput, priceBookLine } from "../features/quotes/builder";
import { calculateQuote, createQuoteVersion, formatBasisPoints, formatCents, listCustomers, listPriceBookItems, loadBusinessPricingContext, upsertJob } from "../lib/data";
import type { BusinessProfile, Customer, PriceBookItem, PricingCalculation, PricingSettings } from "../lib/types";

type Step = 1 | 2 | 3 | 4;

function factorToBasisPoints(value: string): number {
  const match = /^(1|2|3|4|5)(?:\.([0-9]{1,4}))?$/.exec(value.trim());
  if (!match) throw new Error("Order factors must be decimals from 1.0000 to 5.0000");
  return Number(match[1]) * 10_000 + Number((match[2] ?? "").padEnd(4, "0") || "0");
}

function nonZero(value: string): boolean {
  return value !== "0" && value !== "0.0" && value !== "0.00" && value !== "0.000" && value !== "0.0000" && value !== "0.00000";
}

export function QuoteWizardPage() {
  const navigate = useNavigate();
  const { business } = useBusiness();
  const [step, setStep] = useState<Step>(1);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [items, setItems] = useState<PriceBookItem[]>([]);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [settings, setSettings] = useState<PricingSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState("");
  const [jobLabel, setJobLabel] = useState("Driveway paving");
  const [address, setAddress] = useState({ line1: "", suburb: "", state: "WA", postcode: "" });
  const [siteNotes, setSiteNotes] = useState("");
  const [existingSurface, setExistingSurface] = useState("");
  const [access, setAccess] = useState("easy");
  const [drainage, setDrainage] = useState("");
  const [disposalRequired, setDisposalRequired] = useState(false);

  const [area, setArea] = useState("");
  const [excavationDepth, setExcavationDepth] = useState("");
  const [baseDepth, setBaseDepth] = useState("");
  const [beddingDepth, setBeddingDepth] = useState("");
  const [edging, setEdging] = useState("0");
  const [roadbaseFactor, setRoadbaseFactor] = useState("");
  const [roadbaseDensity, setRoadbaseDensity] = useState("");
  const [beddingFactor, setBeddingFactor] = useState("");
  const [quantities, setQuantities] = useState<PavingQuantityResult | null>(null);

  const [paverItemId, setPaverItemId] = useState("");
  const [baseItemId, setBaseItemId] = useState("");
  const [beddingItemId, setBeddingItemId] = useState("");
  const [edgingItemId, setEdgingItemId] = useState("");
  const [labourItemId, setLabourItemId] = useState("");
  const [labourQty, setLabourQty] = useState("");
  const [equipmentItemId, setEquipmentItemId] = useState("");
  const [equipmentQty, setEquipmentQty] = useState("");
  const [disposalItemId, setDisposalItemId] = useState("");
  const [disposalQty, setDisposalQty] = useState("");
  const [calculation, setCalculation] = useState<PricingCalculation | null>(null);
  const [customerMessage, setCustomerMessage] = useState("Paving and hardscape works as detailed in this quote.");
  const [assumptions, setAssumptions] = useState("");
  const [exclusions, setExclusions] = useState("");

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void Promise.all([
      listCustomers(business.businessId),
      listPriceBookItems(business.businessId),
      loadBusinessPricingContext(business.businessId),
    ]).then(([nextCustomers, nextItems, context]) => {
      setCustomers(nextCustomers);
      setItems(nextItems);
      setProfile(context.profile);
      setSettings(context.settings);
      if (nextCustomers.length === 1) setCustomerId(nextCustomers[0].id);
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Quote setup failed"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const options = (unit: string, type = "material") => items.filter((item) => item.item_type === type && item.unit_code === unit);
  const resourceOptions = (type: string) => items.filter((item) => item.item_type === type);

  function confirmQuantities() {
    setError(null);
    try {
      const result = calculatePavingQuantities({
        areaM2: area,
        excavationDepthMm: excavationDepth || "0",
        baseDepthMm: baseDepth || "0",
        beddingDepthMm: beddingDepth || "0",
        edgingM: edging || "0",
        factors: {
          roadbaseCompactionFactorBasisPoints: factorToBasisPoints(roadbaseFactor),
          roadbaseLooseDensityTonnesPerM3: roadbaseDensity,
          beddingCompactionFactorBasisPoints: factorToBasisPoints(beddingFactor),
        },
      });
      setQuantities(result);
      setCalculation(null);
      setStep(3);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Measurements are invalid");
    }
  }

  async function priceJob() {
    if (!business || !profile || !settings || !quantities) return;
    setBusy(true);
    setError(null);
    try {
      if (!paverItemId) throw new Error("Select the paving product");
      if (nonZero(quantities.roadbaseTonnes) && !baseItemId) throw new Error("Select the roadbase product");
      if (nonZero(quantities.beddingSandOrderVolumeM3) && !beddingItemId) throw new Error("Select the bedding product");
      if (nonZero(quantities.edgingM) && !edgingItemId) throw new Error("Select an edging price-book item");
      if (disposalRequired && (!disposalItemId || !disposalQty)) throw new Error("Disposal was marked required. Select a disposal item and quantity");

      const lines: ReturnType<typeof priceBookLine>[] = [];
      const add = (id: string, quantity: string, lineId: string) => {
        if (!id || !quantity || !nonZero(quantity)) return;
        const item = itemById.get(id);
        if (!item) throw new Error(`Approved item missing for ${lineId}`);
        lines.push(priceBookLine(item, quantity, lineId, settings.default_markup_basis_points));
      };
      add(paverItemId, quantities.pavingAreaM2, "pavers");
      add(baseItemId, quantities.roadbaseTonnes, "roadbase");
      add(beddingItemId, quantities.beddingSandOrderVolumeM3, "bedding");
      add(edgingItemId, quantities.edgingM, "edging");
      add(labourItemId, labourQty, "labour");
      add(equipmentItemId, equipmentQty, "equipment");
      add(disposalItemId, disposalQty, "disposal");

      const input = buildPricingInput({
        businessId: business.businessId,
        gstRegistered: profile.gst_registered,
        gstRateBasisPoints: profile.gst_rate_basis_points,
        defaultMarkupBasisPoints: settings.default_markup_basis_points,
        depositBasisPoints: settings.material_deposit_basis_points,
        lines,
      });
      setCalculation(await calculateQuote(input));
      setStep(4);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Pricing failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveQuote() {
    if (!business || !profile || !calculation || !customerId) return;
    setBusy(true);
    setError(null);
    try {
      const addressParts = [address.line1.trim(), address.suburb.trim(), address.state.trim(), address.postcode.trim()];
      const filled = addressParts.filter(Boolean).length;
      if (filled !== 0 && filled !== 4) throw new Error("Complete all job address fields or leave all four blank");
      const job = await upsertJob(business.businessId, {
        customerId,
        label: jobLabel.trim(),
        description: [existingSurface && `Existing surface: ${existingSurface}`, access && `Access: ${access}`, drainage && `Drainage: ${drainage}`].filter(Boolean).join(". ") || undefined,
        status: "quoting",
        addressLine1: filled ? addressParts[0] : undefined,
        suburb: filled ? addressParts[1] : undefined,
        state: filled ? addressParts[2] : undefined,
        postcode: filled ? addressParts[3] : undefined,
        siteNotes: siteNotes.trim() || undefined,
      });
      const result = await createQuoteVersion({
        businessId: business.businessId,
        customerId,
        jobId: job.jobId,
        calculation,
        customerMessage: customerMessage.trim(),
        assumptions: assumptions.split("\n").map((value) => value.trim()).filter(Boolean),
        exclusions: exclusions.split("\n").map((value) => value.trim()).filter(Boolean),
        internalNotes: siteNotes.trim() ? [siteNotes.trim()] : [],
        confirmationItems: ["Contractor confirmed site quantities before pricing"],
        paymentTerms: profile.payment_terms,
        validUntil: addDaysIso(profile.default_quote_valid_days),
      });
      navigate(`/quotes/${result.quoteId}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Quote could not be saved");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Page><LoadingBlock label="Loading quote tools…" /></Page>;

  return (
    <Page>
      <PageHeader title="New Quote" description={`Step ${step} of 4 · deterministic paving workflow`} />
      {error ? <ErrorBanner message={error} /> : null}

      {step === 1 ? <div className="space-y-4">
        <Card className="space-y-4">
          <Field label="Customer">
            <Select value={customerId} onChange={(event) => setCustomerId(event.target.value)} required>
              <option value="">Select customer</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}
            </Select>
          </Field>
          {customers.length === 0 ? <p className="text-sm text-slate-600">No customers yet. <Link className="font-semibold underline" to="/customers/new">Add a customer first.</Link></p> : null}
          <Field label="Job name"><Input value={jobLabel} onChange={(event) => setJobLabel(event.target.value)} required /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Address"><Input value={address.line1} onChange={(event) => setAddress({ ...address, line1: event.target.value })} /></Field>
            <Field label="Suburb"><Input value={address.suburb} onChange={(event) => setAddress({ ...address, suburb: event.target.value })} /></Field>
            <Field label="State"><Select value={address.state} onChange={(event) => setAddress({ ...address, state: event.target.value })}>{["WA","NSW","VIC","QLD","SA","TAS","ACT","NT"].map((state) => <option key={state}>{state}</option>)}</Select></Field>
            <Field label="Postcode"><Input inputMode="numeric" maxLength={4} value={address.postcode} onChange={(event) => setAddress({ ...address, postcode: event.target.value })} /></Field>
          </div>
          <Field label="Existing surface"><Input value={existingSurface} onChange={(event) => setExistingSurface(event.target.value)} placeholder="e.g. existing paving" /></Field>
          <Field label="Access"><Select value={access} onChange={(event) => setAccess(event.target.value)}><option value="easy">Easy</option><option value="moderate">Moderate</option><option value="restricted">Restricted</option></Select></Field>
          <Field label="Drainage"><Input value={drainage} onChange={(event) => setDrainage(event.target.value)} placeholder="None, existing, new channel drain…" /></Field>
          <Field label="Site notes"><Textarea value={siteNotes} onChange={(event) => setSiteNotes(event.target.value)} /></Field>
          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm"><input type="checkbox" checked={disposalRequired} onChange={(event) => setDisposalRequired(event.target.checked)} /> Disposal required</label>
        </Card>
        <Button className="w-full" disabled={!customerId || jobLabel.trim().length < 2} onClick={() => setStep(2)}>Measurements</Button>
      </div> : null}

      {step === 2 ? <div className="space-y-4">
        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Area m²"><Input inputMode="decimal" value={area} onChange={(event) => setArea(event.target.value)} /></Field>
            <Field label="Edging m"><Input inputMode="decimal" value={edging} onChange={(event) => setEdging(event.target.value)} /></Field>
            <Field label="Excavation depth mm"><Input inputMode="decimal" value={excavationDepth} onChange={(event) => setExcavationDepth(event.target.value)} /></Field>
            <Field label="Base depth mm"><Input inputMode="decimal" value={baseDepth} onChange={(event) => setBaseDepth(event.target.value)} /></Field>
            <Field label="Bedding depth mm"><Input inputMode="decimal" value={beddingDepth} onChange={(event) => setBeddingDepth(event.target.value)} /></Field>
          </div>
          <div className="border-t border-slate-100 pt-4">
            <h2 className="text-sm font-semibold">Physical order factors</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Required inputs. QuickQuote will not guess compaction or bulk-density factors.</p>
          </div>
          <Field label="Roadbase order factor" hint="Example format: 1.2000"><Input inputMode="decimal" value={roadbaseFactor} onChange={(event) => setRoadbaseFactor(event.target.value)} /></Field>
          <Field label="Roadbase loose density t/m³" hint="Enter the supplier/business-approved density"><Input inputMode="decimal" value={roadbaseDensity} onChange={(event) => setRoadbaseDensity(event.target.value)} /></Field>
          <Field label="Bedding order factor" hint="Example format: 1.1000"><Input inputMode="decimal" value={beddingFactor} onChange={(event) => setBeddingFactor(event.target.value)} /></Field>
        </Card>
        <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(1)}>Back</Button><Button className="flex-1" onClick={confirmQuantities}>Calculate quantities</Button></div>
      </div> : null}

      {step === 3 && quantities ? <div className="space-y-4">
        <Card>
          <h2 className="text-sm font-semibold">Confirmed base quantities</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div><span className="text-slate-500">Paving</span><div className="font-semibold">{quantities.pavingAreaM2} m²</div></div>
            <div><span className="text-slate-500">Excavation</span><div className="font-semibold">{quantities.excavationVolumeM3} m³</div></div>
            <div><span className="text-slate-500">Roadbase</span><div className="font-semibold">{quantities.roadbaseTonnes} t</div></div>
            <div><span className="text-slate-500">Bedding</span><div className="font-semibold">{quantities.beddingSandOrderVolumeM3} m³</div></div>
            <div><span className="text-slate-500">Edging</span><div className="font-semibold">{quantities.edgingM} m</div></div>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">These are physical base quantities. Price-book waste is applied later by pricing-v2 and is not applied here.</p>
        </Card>
        <Card className="space-y-4">
          <ItemSelect label="Paver product" value={paverItemId} onChange={setPaverItemId} items={options("m2")} required />
          {nonZero(quantities.roadbaseTonnes) ? <ItemSelect label="Roadbase product" value={baseItemId} onChange={setBaseItemId} items={options("tonne")} required /> : null}
          {nonZero(quantities.beddingSandOrderVolumeM3) ? <ItemSelect label="Bedding product" value={beddingItemId} onChange={setBeddingItemId} items={options("m3")} required /> : null}
          {nonZero(quantities.edgingM) ? <ItemSelect label="Edging item" value={edgingItemId} onChange={setEdgingItemId} items={options("m")} required /> : null}
        </Card>
        <Card className="space-y-4">
          <h2 className="text-sm font-semibold">Labour, machinery &amp; disposal</h2>
          <ResourceSelect label="Labour" value={labourItemId} quantity={labourQty} onItem={setLabourItemId} onQuantity={setLabourQty} items={resourceOptions("labour")} />
          <ResourceSelect label="Equipment" value={equipmentItemId} quantity={equipmentQty} onItem={setEquipmentItemId} onQuantity={setEquipmentQty} items={resourceOptions("equipment")} />
          <ResourceSelect label="Disposal" value={disposalItemId} quantity={disposalQty} onItem={setDisposalItemId} onQuantity={setDisposalQty} items={resourceOptions("disposal")} />
        </Card>
        <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(2)}>Change measurements</Button><Button className="flex-1" disabled={busy} onClick={() => void priceJob()}>{busy ? "Pricing…" : "Review price"}</Button></div>
      </div> : null}

      {step === 4 && calculation && settings ? <div className="space-y-4">
        <Card>
          <h2 className="text-sm font-semibold">Internal profitability</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <Metric label="Total cost ex GST" value={formatCents(calculation.totalCostCentsExGst)} />
            <Metric label="Sell ex GST" value={formatCents(calculation.subtotalCentsExGst)} />
            <Metric label="GST" value={formatCents(calculation.gstCents)} />
            <Metric label="Customer total" value={formatCents(calculation.totalCentsIncGst)} strong />
            <Metric label="Gross profit" value={formatCents(calculation.grossProfitCentsExGst)} />
            <Metric label="Gross margin" value={formatBasisPoints(calculation.grossMarginBasisPoints)} />
            <Metric label="Default markup" value={formatBasisPoints(settings.default_markup_basis_points)} />
            <Metric label="Deposit" value={formatCents(calculation.depositCentsIncGst)} />
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">Markup and margin are shown separately. Supabase will independently rebuild this calculation before saving the quote.</p>
        </Card>
        <Card className="space-y-4">
          <Field label="Customer message"><Textarea value={customerMessage} onChange={(event) => setCustomerMessage(event.target.value)} /></Field>
          <Field label="Assumptions" hint="One per line"><Textarea value={assumptions} onChange={(event) => setAssumptions(event.target.value)} /></Field>
          <Field label="Exclusions" hint="One per line"><Textarea value={exclusions} onChange={(event) => setExclusions(event.target.value)} /></Field>
        </Card>
        <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(3)}>Back</Button><Button className="flex-1" disabled={busy || customerMessage.trim().length === 0} onClick={() => void saveQuote()}>{busy ? "Saving…" : "Create quote"}</Button></div>
      </div> : null}
    </Page>
  );
}

function ItemSelect({ label, value, onChange, items, required = false }: { label: string; value: string; onChange: (value: string) => void; items: PriceBookItem[]; required?: boolean }) {
  return <Field label={label}><Select value={value} required={required} onChange={(event) => onChange(event.target.value)}><option value="">Select approved item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.item_name} · {item.item_code}</option>)}</Select></Field>;
}

function ResourceSelect({ label, value, quantity, onItem, onQuantity, items }: { label: string; value: string; quantity: string; onItem: (value: string) => void; onQuantity: (value: string) => void; items: PriceBookItem[] }) {
  const selected = items.find((item) => item.id === value);
  return <div className="grid grid-cols-[1fr_96px] gap-2"><Field label={label}><Select value={value} onChange={(event) => onItem(event.target.value)}><option value="">Not included</option>{items.map((item) => <option key={item.id} value={item.id}>{item.item_name}</option>)}</Select></Field><Field label={selected ? selected.unit_code : "Qty"}><Input inputMode="decimal" value={quantity} disabled={!value} onChange={(event) => onQuantity(event.target.value)} /></Field></div>;
}

function Metric({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div><div className="text-xs text-slate-500">{label}</div><div className={`mt-1 ${strong ? "text-xl font-bold" : "font-semibold"}`}>{value}</div></div>;
}
