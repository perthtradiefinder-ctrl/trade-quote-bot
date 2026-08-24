import { Check, ChevronLeft, ChevronRight, Calculator, LockKeyhole } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { calculatePavingQuantities, type PavingQuantityResult } from "../../lib/quantities/paving";
import { Button, Card, EmptyState, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { calculateQuote, createQuoteVersion, formatBasisPoints, formatCents, listCustomers, listJobs, listPriceBookItems, loadBusinessPricingContext } from "../lib/data";
import type { BusinessProfile, Customer, Job, PriceBookItem, PricingCalculation, PricingInput, PricingLineInput, PricingSettings } from "../lib/types";

const STEPS = ["Job", "Measurements", "Materials", "Labour & equipment", "Review"] as const;
const SERVICE_TYPES = ["New paving installation", "Driveway paving", "Remove and replace paving", "Pool paving", "Paving repairs"];

type Measurements = {
  areaM2: string;
  excavationDepthMm: string;
  baseDepthMm: string;
  beddingDepthMm: string;
  edgingM: string;
  roadbaseCompactionFactor: string;
  roadbaseDensity: string;
  beddingCompactionFactor: string;
};

const EMPTY_MEASUREMENTS: Measurements = {
  areaM2: "",
  excavationDepthMm: "",
  baseDepthMm: "",
  beddingDepthMm: "",
  edgingM: "",
  roadbaseCompactionFactor: "",
  roadbaseDensity: "",
  beddingCompactionFactor: "",
};

function validDecimal(value: string, allowZero = false) {
  if (!/^(0|[1-9][0-9]*)(?:\.[0-9]{1,5})?$/.test(value.trim())) return false;
  const numeric = Number(value);
  return Number.isFinite(numeric) && (allowZero ? numeric >= 0 : numeric > 0);
}

function pricingLine(item: PriceBookItem, quantity: string, lineId: string, defaultMarkupBasisPoints: number): PricingLineInput {
  const pricingMode = item.unit_sell_cents_ex_gst === null ? "cost_plus" : "fixed_sell";
  return {
    lineId,
    itemCode: item.item_code,
    itemName: item.item_name,
    itemType: item.item_type,
    unitCode: item.unit_code,
    quantity,
    pricingMode,
    unitCostCentsExGst: item.unit_cost_cents_ex_gst,
    unitSellCentsExGst: pricingMode === "fixed_sell" ? item.unit_sell_cents_ex_gst : null,
    wasteBasisPoints: item.default_waste_basis_points,
    markupBasisPoints: pricingMode === "cost_plus" ? defaultMarkupBasisPoints : null,
    gstApplicable: item.gst_applicable,
    source: { kind: "price_book_item_version", itemId: item.id, version: item.current_version },
  };
}

function ItemSelect({ label, value, onChange, items, required = false }: { label: string; value: string; onChange: (value: string) => void; items: PriceBookItem[]; required?: boolean }) {
  return <Field label={label}><Select value={value} onChange={(event) => onChange(event.target.value)} required={required}><option value="">{required ? "Select approved item" : "Not required"}</option>{items.map((item) => <option key={item.id} value={item.id}>{item.item_name} · {item.unit_code}</option>)}</Select></Field>;
}

export function NewQuotePage() {
  const { business } = useBusiness();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [items, setItems] = useState<PriceBookItem[]>([]);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [settings, setSettings] = useState<PricingSettings | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [jobId, setJobId] = useState(searchParams.get("job") ?? "");
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [measurements, setMeasurements] = useState<Measurements>(EMPTY_MEASUREMENTS);
  const [quantities, setQuantities] = useState<PavingQuantityResult | null>(null);
  const [quantitiesConfirmed, setQuantitiesConfirmed] = useState(false);
  const [paverItemId, setPaverItemId] = useState("");
  const [roadbaseItemId, setRoadbaseItemId] = useState("");
  const [beddingItemId, setBeddingItemId] = useState("");
  const [edgingItemId, setEdgingItemId] = useState("");
  const [labourItemId, setLabourItemId] = useState("");
  const [labourQty, setLabourQty] = useState("");
  const [equipmentItemId, setEquipmentItemId] = useState("");
  const [equipmentQty, setEquipmentQty] = useState("");
  const [disposalItemId, setDisposalItemId] = useState("");
  const [disposalQty, setDisposalQty] = useState("");
  const [calculation, setCalculation] = useState<PricingCalculation | null>(null);
  const [customerMessage, setCustomerMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void Promise.all([
      listCustomers(business.businessId),
      listJobs(business.businessId),
      listPriceBookItems(business.businessId),
      loadBusinessPricingContext(business.businessId),
    ]).then(([nextCustomers, nextJobs, nextItems, context]) => {
      setCustomers(nextCustomers.filter((customer) => customer.status === "active"));
      setJobs(nextJobs);
      setItems(nextItems);
      setProfile(context.profile);
      setSettings(context.settings);
      const requestedJob = nextJobs.find((job) => job.id === (searchParams.get("job") ?? ""));
      if (requestedJob) {
        setJobId(requestedJob.id);
        setCustomerId(requestedJob.customer_id);
      }
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Quote setup failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  useEffect(() => {
    setQuantities(null);
    setQuantitiesConfirmed(false);
    setCalculation(null);
  }, [measurements]);

  useEffect(() => {
    if (!jobId) return;
    const job = jobs.find((item) => item.id === jobId);
    if (job) setCustomerId(job.customer_id);
  }, [jobId, jobs]);

  useEffect(() => {
    const job = jobs.find((item) => item.id === jobId);
    if (job && !customerMessage) setCustomerMessage(`${serviceType} quote for ${job.label}.`);
  }, [jobId, serviceType]);

  const selectedJob = jobs.find((job) => job.id === jobId);
  const filteredJobs = customerId ? jobs.filter((job) => job.customer_id === customerId) : jobs;
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const pavers = items.filter((item) => item.item_type === "material" && item.unit_code === "m2");
  const roadbase = items.filter((item) => item.item_type === "material" && item.unit_code === "tonne");
  const bedding = items.filter((item) => item.item_type === "material" && item.unit_code === "m3");
  const edging = items.filter((item) => item.item_type === "material" && item.unit_code === "m");
  const labour = items.filter((item) => item.item_type === "labour");
  const equipment = items.filter((item) => item.item_type === "equipment");
  const disposal = items.filter((item) => item.item_type === "disposal");

  function updateMeasurement(key: keyof Measurements, value: string) {
    setMeasurements((current) => ({ ...current, [key]: value }));
  }

  function deriveQuantities() {
    setError(null);
    try {
      const roadFactor = Number(measurements.roadbaseCompactionFactor);
      const beddingFactor = Number(measurements.beddingCompactionFactor);
      if (!Number.isInteger(roadFactor) || roadFactor < 10000 || roadFactor > 50000 || !Number.isInteger(beddingFactor) || beddingFactor < 10000 || beddingFactor > 50000) {
        throw new Error("Compaction/order factors must be whole basis-point values between 10000 and 50000. Example: 12000 = 1.2×. Use your business-approved factors; QuickQuote will not guess them.");
      }
      const next = calculatePavingQuantities({
        areaM2: measurements.areaM2,
        excavationDepthMm: measurements.excavationDepthMm,
        baseDepthMm: measurements.baseDepthMm,
        beddingDepthMm: measurements.beddingDepthMm,
        edgingM: measurements.edgingM,
        factors: {
          roadbaseCompactionFactorBasisPoints: roadFactor,
          roadbaseLooseDensityTonnesPerM3: measurements.roadbaseDensity,
          beddingCompactionFactorBasisPoints: beddingFactor,
        },
      });
      setQuantities(next);
      return next;
    } catch (cause) {
      setQuantities(null);
      setQuantitiesConfirmed(false);
      setError(cause instanceof Error ? cause.message : "Measurements are invalid");
      return null;
    }
  }

  function buildPricingInput(): PricingInput {
    if (!business || !profile || !settings || !quantities || !quantitiesConfirmed) throw new Error("Confirmed quantities are required before pricing.");
    const lines: PricingLineInput[] = [];
    const required: Array<[string, string, string]> = [
      [paverItemId, quantities.pavingAreaM2, "pavers"],
      [roadbaseItemId, quantities.roadbaseTonnes, "roadbase"],
      [beddingItemId, quantities.beddingSandOrderVolumeM3, "bedding"],
    ];
    if (Number(quantities.edgingM) > 0) required.push([edgingItemId, quantities.edgingM, "edging"]);
    for (const [id, quantity, lineId] of required) {
      const item = itemById.get(id);
      if (!item) throw new Error(`Select an approved ${lineId} price-book item.`);
      lines.push(pricingLine(item, quantity, lineId, settings.default_markup_basis_points));
    }
    for (const [id, quantity, lineId] of [
      [labourItemId, labourQty, "labour"],
      [equipmentItemId, equipmentQty, "equipment"],
      [disposalItemId, disposalQty, "disposal"],
    ] as const) {
      if (!id && !quantity) continue;
      const item = itemById.get(id);
      if (!item || !validDecimal(quantity)) throw new Error(`Select an approved ${lineId} item and enter a valid quantity.`);
      lines.push(pricingLine(item, quantity, lineId, settings.default_markup_basis_points));
    }
    return {
      businessId: business.businessId,
      currencyCode: "AUD",
      gstRegistered: profile.gst_registered,
      gstRateBasisPoints: profile.gst_rate_basis_points,
      defaultMarkupBasisPoints: settings.default_markup_basis_points,
      depositBasisPoints: settings.material_deposit_basis_points,
      depositItemTypes: ["material"],
      lines,
    };
  }

  async function priceQuote() {
    setBusy(true);
    setError(null);
    try {
      const result = await calculateQuote(buildPricingInput());
      if (result.calculationVersion !== "pricing-v2") throw new Error("Pricing engine version mismatch. Quote creation stopped.");
      setCalculation(result);
      setStep(4);
    } catch (cause) {
      setCalculation(null);
      setError(cause instanceof Error ? cause.message : "Pricing failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveQuote() {
    if (!business || !calculation || !selectedJob || !customerId || !profile) return;
    if (selectedJob.status === "accepted") {
      setError("Accepted jobs cannot be silently repriced.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const validUntil = new Date();
      validUntil.setDate(validUntil.getDate() + profile.default_quote_valid_days);
      const result = await createQuoteVersion({
        businessId: business.businessId,
        customerId,
        jobId: selectedJob.id,
        calculation,
        customerMessage: customerMessage.trim() || `${serviceType} quote for ${selectedJob.label}.`,
        assumptions: [],
        exclusions: [],
        internalNotes: [`Service template: ${serviceType}`],
        confirmationItems: ["Site quantities confirmed by estimator"],
        paymentTerms: profile.payment_terms,
        validUntil: validUntil.toISOString().slice(0, 10),
      });
      navigate(`/quotes/${result.quoteId}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Quote could not be saved");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Page><LoadingBlock label="Loading quote workspace…" /></Page>;

  return (
    <Page>
      <PageHeader title="New Quote" description="Paving quantities first. Deterministic pricing second." />
      {error ? <ErrorBanner message={error} /> : null}
      <div className="mb-5 grid grid-cols-5 gap-1">{STEPS.map((label, index) => <button key={label} type="button" onClick={() => index <= step && setStep(index)} className={`rounded-lg px-1 py-2 text-[10px] font-semibold sm:text-xs ${index === step ? "bg-slate-950 text-white" : index < step ? "bg-slate-200 text-slate-800" : "bg-white text-slate-400"}`}>{index + 1}. {label}</button>)}</div>

      {step === 0 ? (
        <div className="space-y-4">
          {customers.length === 0 ? <EmptyState title="Create a customer first" body="A quote must belong to a business customer and job." /> : <Card className="space-y-4">
            <Field label="Customer"><Select value={customerId} onChange={(event) => { setCustomerId(event.target.value); setJobId(""); }}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}</Select></Field>
            <Field label="Job"><Select value={jobId} onChange={(event) => setJobId(event.target.value)} disabled={!customerId}><option value="">Select job</option>{filteredJobs.map((job) => <option key={job.id} value={job.id}>{job.label}</option>)}</Select></Field>
            <Field label="Paving template"><Select value={serviceType} onChange={(event) => setServiceType(event.target.value)}>{SERVICE_TYPES.map((value) => <option key={value}>{value}</option>)}</Select></Field>
          </Card>}
          <div className="flex items-center justify-between"><Link to="/customers/new" className="text-sm font-semibold text-slate-600 underline">Add customer</Link>{customerId ? <Link to={`/customers/${customerId}/jobs/new`} className="text-sm font-semibold text-slate-600 underline">Add job</Link> : null}</div>
          <Button className="w-full" disabled={!customerId || !jobId} onClick={() => setStep(1)}>Measurements <ChevronRight size={17} className="ml-1 inline" /></Button>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div><h2 className="font-semibold text-slate-950">Measured site quantities</h2><p className="mt-1 text-sm leading-6 text-slate-500">Enter observed dimensions and your approved physical conversion factors. These factors are not price-book waste.</p></div>
            <div className="grid grid-cols-2 gap-3"><Field label="Area m²"><Input inputMode="decimal" value={measurements.areaM2} onChange={(event) => updateMeasurement("areaM2", event.target.value)} /></Field><Field label="Edging m"><Input inputMode="decimal" value={measurements.edgingM} onChange={(event) => updateMeasurement("edgingM", event.target.value)} /></Field></div>
            <div className="grid grid-cols-3 gap-2"><Field label="Excav. mm"><Input inputMode="decimal" value={measurements.excavationDepthMm} onChange={(event) => updateMeasurement("excavationDepthMm", event.target.value)} /></Field><Field label="Base mm"><Input inputMode="decimal" value={measurements.baseDepthMm} onChange={(event) => updateMeasurement("baseDepthMm", event.target.value)} /></Field><Field label="Bedding mm"><Input inputMode="decimal" value={measurements.beddingDepthMm} onChange={(event) => updateMeasurement("beddingDepthMm", event.target.value)} /></Field></div>
            <div className="border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold text-slate-900">Physical ordering factors</h3><p className="mt-1 text-xs leading-5 text-slate-500">Required because they materially affect quantities. QuickQuote does not guess these values.</p></div>
            <Field label="Roadbase compaction/order factor (basis points)" hint="10000 = 1.0×, 12000 = 1.2×"><Input inputMode="numeric" value={measurements.roadbaseCompactionFactor} onChange={(event) => updateMeasurement("roadbaseCompactionFactor", event.target.value)} /></Field>
            <Field label="Roadbase loose density (tonnes/m³)"><Input inputMode="decimal" value={measurements.roadbaseDensity} onChange={(event) => updateMeasurement("roadbaseDensity", event.target.value)} /></Field>
            <Field label="Bedding compaction/order factor (basis points)" hint="10000 = 1.0×, 11000 = 1.1×"><Input inputMode="numeric" value={measurements.beddingCompactionFactor} onChange={(event) => updateMeasurement("beddingCompactionFactor", event.target.value)} /></Field>
            <Button type="button" variant="secondary" className="w-full" onClick={deriveQuantities}><Calculator size={17} className="mr-2 inline" /> Calculate physical quantities</Button>
          </Card>
          {quantities ? <Card><h3 className="font-semibold text-slate-950">Calculated quantities</h3><dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">{[["Paving", `${quantities.pavingAreaM2} m²`],["Excavation", `${quantities.excavationVolumeM3} m³`],["Roadbase", `${quantities.roadbaseTonnes} t`],["Roadbase loose", `${quantities.roadbaseOrderVolumeM3} m³`],["Bedding sand", `${quantities.beddingSandOrderVolumeM3} m³`],["Edging", `${quantities.edgingM} m`]].map(([name, value]) => <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="mt-0.5 font-semibold text-slate-900">{value}</dd></div>)}</dl><label className="mt-5 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={quantitiesConfirmed} onChange={(event) => setQuantitiesConfirmed(event.target.checked)} /><span><strong className="block text-slate-900">I confirm these site quantities</strong><span className="mt-1 block text-xs leading-5 text-slate-500">Price-book waste is applied later by pricing and has not been added here.</span></span></label></Card> : null}
          <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(0)}><ChevronLeft size={17} className="mr-1 inline" /> Back</Button><Button className="flex-1" disabled={!quantities || !quantitiesConfirmed} onClick={() => setStep(2)}>Materials <ChevronRight size={17} className="ml-1 inline" /></Button></div>
        </div>
      ) : null}

      {step === 2 && quantities ? (
        <div className="space-y-4"><Card className="space-y-4"><div><h2 className="font-semibold text-slate-950">Approved materials</h2><p className="mt-1 text-sm text-slate-500">Select only price-book items. Waste comes from each approved price-book version.</p></div><ItemSelect label={`Pavers · ${quantities.pavingAreaM2} m²`} value={paverItemId} onChange={setPaverItemId} items={pavers} required /><ItemSelect label={`Roadbase · ${quantities.roadbaseTonnes} t`} value={roadbaseItemId} onChange={setRoadbaseItemId} items={roadbase} required /><ItemSelect label={`Bedding · ${quantities.beddingSandOrderVolumeM3} m³`} value={beddingItemId} onChange={setBeddingItemId} items={bedding} required />{Number(quantities.edgingM) > 0 ? <ItemSelect label={`Edging · ${quantities.edgingM} m`} value={edgingItemId} onChange={setEdgingItemId} items={edging} required /> : null}</Card><div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(1)}>Back</Button><Button className="flex-1" disabled={!paverItemId || !roadbaseItemId || !beddingItemId || (Number(quantities.edgingM) > 0 && !edgingItemId)} onClick={() => setStep(3)}>Labour &amp; equipment</Button></div></div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-4"><Card className="space-y-5"><div><h2 className="font-semibold text-slate-950">Labour, machinery &amp; disposal</h2><p className="mt-1 text-sm text-slate-500">Optional here, but if selected the quantity is required. Rates come from the approved price book.</p></div>{[["Labour", labourItemId, setLabourItemId, labourQty, setLabourQty, labour],["Equipment", equipmentItemId, setEquipmentItemId, equipmentQty, setEquipmentQty, equipment],["Disposal", disposalItemId, setDisposalItemId, disposalQty, setDisposalQty, disposal]].map(([label, id, setId, qty, setQty, choices]) => <div key={label as string} className="grid grid-cols-[1fr_100px] gap-2"><ItemSelect label={label as string} value={id as string} onChange={setId as (value: string) => void} items={choices as PriceBookItem[]} /><Field label="Qty"><Input inputMode="decimal" value={qty as string} onChange={(event) => (setQty as (value: string) => void)(event.target.value)} disabled={!id} /></Field></div>)}</Card><div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(2)}>Back</Button><Button className="flex-1" disabled={busy} onClick={() => void priceQuote()}>{busy ? "Calculating…" : "Calculate price"}</Button></div></div>
      ) : null}

      {step === 4 && calculation ? (
        <div className="space-y-4"><Card><div className="flex items-center gap-2"><LockKeyhole size={18} className="text-slate-500" /><h2 className="font-semibold text-slate-950">Internal profitability</h2></div><div className="mt-4 space-y-2 text-sm">{calculation.lines.map((line) => <div key={line.lineId} className="flex items-start justify-between gap-4 border-b border-slate-100 pb-2"><div><div className="font-medium text-slate-900">{line.itemName}</div><div className="text-xs text-slate-500">{line.quantity} {line.unitCode} · waste {(line.wasteBasisPoints / 100).toFixed(0)}%</div></div><div className="text-right"><div className="font-semibold">{formatCents(line.lineSellCentsExGst)}</div><div className="text-xs text-slate-500">cost {formatCents(line.lineCostCentsExGst)}</div></div></div>)}<div className="pt-2"><div className="flex justify-between"><span>Total cost ex GST</span><strong>{formatCents(calculation.totalCostCentsExGst)}</strong></div><div className="mt-2 flex justify-between"><span>Sell ex GST</span><strong>{formatCents(calculation.subtotalCentsExGst)}</strong></div><div className="mt-2 flex justify-between"><span>GST</span><strong>{formatCents(calculation.gstCents)}</strong></div><div className="mt-2 flex justify-between text-base"><span>Customer total</span><strong>{formatCents(calculation.totalCentsIncGst)}</strong></div><div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3"><div><div className="text-xs text-slate-500">Gross profit ex GST</div><div className="mt-1 font-bold">{formatCents(calculation.grossProfitCentsExGst)}</div></div><div><div className="text-xs text-slate-500">Gross margin</div><div className="mt-1 font-bold">{formatBasisPoints(calculation.grossMarginBasisPoints)}</div></div></div>{settings ? <div className="mt-3 text-xs leading-5 text-slate-500">Default markup: {formatBasisPoints(settings.default_markup_basis_points)}. Markup and margin are different measures; QuickQuote calculates both deterministically.</div> : null}</div></div></Card><Card><Field label="Customer quote message"><Textarea value={customerMessage} onChange={(event) => setCustomerMessage(event.target.value)} maxLength={12000} required /></Field><div className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs leading-5 text-emerald-800"><Check size={16} className="mt-0.5 shrink-0" /> The database will independently rebuild every price-book line, waste amount, markup, GST, deposit, profit and margin before saving.</div></Card><div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => { setCalculation(null); setStep(3); }}>Back</Button><Button className="flex-1" disabled={busy || !customerMessage.trim()} onClick={() => void saveQuote()}>{busy ? "Saving…" : "Create quote"}</Button></div></div>
      ) : null}
    </Page>
  );
}
