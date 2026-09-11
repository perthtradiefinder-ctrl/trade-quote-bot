import { AlertTriangle, Calculator, Check, ChevronLeft, ChevronRight, LockKeyhole, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { calculatePavingQuantities, calculateQuantityWithWasteBasisPoints, type PavingQuantityResult } from "../../lib/quantities/paving";
import { calculateEdgingHaunchingQuantities } from "../../lib/quantities/edging";
import { Button, Card, EmptyState, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { addDaysIso, buildPricingInput, priceBookLine } from "../features/quotes/builder";
import { inferExplicitWastePercent, inferPaverSupplyMethod, materialRequirementReady, materialSupplyLabel, percentToBasisPoints, shouldPriceMaterial, type MaterialSupplyMethod } from "../features/quotes/materials";
import { extractSupplierPriceReference, findApprovedMaterialMatch, formatMaterialQuantity, formatSupplierPriceReference, inferPaverMaterialName, type ApprovedMaterialMatch } from "../features/quotes/material-matching";
import { MissingMaterialApproval } from "../features/quotes/MissingMaterialApproval";
import { buildCustomerScopeDraft } from "../features/quotes/customer-scope";
import { calculatePaverBorderPlan, type PaverBorderPlan } from "../features/quotes/paver-border";
import { calculatePaverPurchasePlan, type MaterialPurchaseRule } from "../features/quotes/paver-purchasing";
import { listMaterialPurchaseRules } from "../features/quotes/purchase-rules-data";
import { detectOperationalRequirements, newWorkCostLine, workCostLinesReady, type OperationalRequirement, type WorkCostLine } from "../features/quotes/work";
import { calculateQuote, createQuoteVersion, formatBasisPoints, formatCents, listCustomers, listJobs, listPriceBookItems, loadBusinessPricingContext } from "../lib/data";
import type { BusinessProfile, Customer, Job, PriceBookItem, PricingCalculation, PricingLineInput, PricingSettings } from "../lib/types";

const STEPS = ["Job", "Measure", "Materials", "Labour", "Review"] as const;
const SERVICE_TYPES = ["New paving installation", "Driveway paving", "Remove and replace paving", "Pool paving", "Paving repairs"];
const NON_MATERIAL_TYPES = new Set(["labour", "equipment", "subcontractor", "disposal", "fee"]);

type Measurements = {
  areaM2: string;
  existingPaversRemovalAreaM2: string;
  excavationAreaM2: string;
  excavationDepthMm: string;
  baseDepthMm: string;
  beddingDepthMm: string;
  edgingM: string;
  roadbaseOrderFactor: string;
  roadbaseDensity: string;
  beddingOrderFactor: string;
};

type IntakeDraft = {
  serviceType?: string;
  areaM2?: string;
  existingPaversRemovalAreaM2?: string;
  excavationAreaM2?: string;
  excavationDepthMm?: string;
  baseDepthMm?: string;
  beddingDepthMm?: string;
  edgingM?: string;
  notes?: string;
  description?: string;
};

type RequirementResolution = "pending" | "priced" | "included" | "excluded";

const EMPTY_MEASUREMENTS: Measurements = {
  areaM2: "",
  existingPaversRemovalAreaM2: "",
  excavationAreaM2: "",
  excavationDepthMm: "0",
  baseDepthMm: "0",
  beddingDepthMm: "0",
  edgingM: "0",
  roadbaseOrderFactor: "",
  roadbaseDensity: "",
  beddingOrderFactor: "",
};

function isPositive(value: string): boolean {
  return /^(0|[1-9][0-9]*)(?:\.[0-9]{1,5})?$/.test(value.trim()) && Number(value) > 0;
}

function isNonNegative(value: string): boolean {
  return /^(0|[1-9][0-9]*)(?:\.[0-9]{1,5})?$/.test(value.trim());
}

function factorToBasisPoints(value: string, name: string): number {
  const match = /^(1|2|3|4|5)(?:\.([0-9]{1,4}))?$/.exec(value.trim());
  if (!match) throw new Error(`${name} must be a multiplier from 1.0000 to 5.0000`);
  return Number(match[1]) * 10_000 + Number((match[2] ?? "").padEnd(4, "0") || "0");
}

function basisPointsToMultiplier(value: number): string {
  return (value / 10_000).toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function inferMaterialName(context: string, kind: "base" | "bedding"): string {
  const source = context.trim();
  if (!source) return kind === "base" ? "Base material" : "Bedding material";
  const labelMatch = kind === "base"
    ? /\bbase(?:\s+material)?\s*:\s*([^.;\n]+)/i.exec(source)
    : /\bbedding(?:\s+material)?\s*:\s*([^.;\n]+)/i.exec(source);
  if (labelMatch?.[1]?.trim()) {
    const value = labelMatch[1].trim().replace(/^\d+(?:\.\d+)?\s*mm\s+/i, "");
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
  if (kind === "base") {
    if (/\bcracker\s+dust\b/i.test(source)) return "Cracker dust";
    if (/\brecycled\s+roadbase\b/i.test(source)) return "Recycled roadbase";
    if (/\broadbase\b/i.test(source)) return "Roadbase";
    return "Base material";
  }
  if (/\byellow\s+sand\b/i.test(source)) return "Yellow sand";
  if (/\bwashed\s+sand\b/i.test(source)) return "Washed sand";
  if (/\bbedding\s+sand\b/i.test(source)) return "Bedding sand";
  return "Bedding material";
}

function splitLines(value: string): string[] {
  return value.split("\n").map((item) => item.trim()).filter(Boolean);
}

function ItemSelect({ label, value, onChange, items, required = false }: { label: string; value: string; onChange: (value: string) => void; items: PriceBookItem[]; required?: boolean }) {
  return (
    <Field label={label}>
      <Select value={value} onChange={(event) => onChange(event.target.value)} required={required}>
        <option value="">{required ? "Select approved item" : "Not required"}</option>
        {items.map((item) => <option key={item.id} value={item.id}>{item.item_name} · {item.unit_code}</option>)}
      </Select>
    </Field>
  );
}

function MaterialSupplyRow({ label, supplyMethod, onSupplyMethodChange, itemId, onItemChange, items, match, supplierReference }: {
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
  const approvedRate = selected ? `$${(selected.unit_cost_cents_ex_gst / 100).toFixed(2)} ex GST / ${selected.unit_code}` : null;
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
          {selected ? <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600"><strong className="text-slate-900">Approved rate:</strong> {approvedRate}{selected.supplier_name ? ` · ${selected.supplier_name}` : ""}. Pricing still uses the approved item version.</div> : null}
        </>
      ) : (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
          <strong className="text-slate-900">{materialSupplyLabel(supplyMethod)}.</strong> The measured quantity is retained for audit, but no material supply price is added.
        </div>
      )}
    </div>
  );
}

function WorkCostRow({ line, index, items, onChange, onRemove, removable }: {
  line: WorkCostLine;
  index: number;
  items: PriceBookItem[];
  onChange: (next: WorkCostLine) => void;
  onRemove: () => void;
  removable: boolean;
}) {
  const selected = items.find((item) => item.id === line.itemId);
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="text-sm font-semibold text-slate-950">Cost line {index + 1}</div>
        {removable ? <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><Trash2 size={14} /> Remove</button> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Approved price-book item">
          <Select value={line.itemId} onChange={(event) => onChange({ ...line, itemId: event.target.value })}>
            <option value="">Not used</option>
            {items.map((item) => <option key={item.id} value={item.id}>{item.item_name} · {item.item_type} · {item.unit_code}</option>)}
          </Select>
        </Field>
        <Field label={selected ? `Qty · ${selected.unit_code}` : "Qty"}>
          <Input inputMode="decimal" value={line.quantity} onChange={(event) => onChange({ ...line, quantity: event.target.value })} disabled={!line.itemId} placeholder={selected ? selected.unit_code : ""} />
        </Field>
      </div>
      {selected ? <div className="mt-2 text-xs leading-5 text-slate-500">Rate comes only from approved price-book item <strong>{selected.item_code}</strong>. Enter the physical quantity for its <strong>{selected.unit_code}</strong> unit.</div> : null}
    </div>
  );
}

function RequirementCard({ requirement, resolution, onResolutionChange, priceLineAvailable }: {
  requirement: OperationalRequirement;
  resolution: RequirementResolution;
  onResolutionChange: (value: RequirementResolution) => void;
  priceLineAvailable: boolean;
}) {
  const quantityText = requirement.explicitQuantity
    ? `${requirement.explicitQuantity}${requirement.unitHint === "m" ? " m" : requirement.unitHint === "each" ? " each" : ""}`
    : null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
      <div className="text-sm font-semibold text-slate-950">{requirement.label}</div>
      <div className="mt-1 text-xs leading-5 text-slate-600">{requirement.detail}</div>
      {quantityText ? <div className="mt-2 inline-flex rounded-full bg-white px-2 py-1 text-xs font-bold text-amber-900">Detected fact: {quantityText}</div> : null}
      <div className="mt-3">
        <Field label="How is this accounted for?">
          <Select value={resolution} onChange={(event) => onResolutionChange(event.target.value as RequirementResolution)}>
            <option value="pending">Confirm before pricing</option>
            <option value="priced">Priced by a Step 4 price-book line</option>
            <option value="included">Included in another selected cost/material line</option>
            <option value="excluded">Explicitly excluded / not applicable</option>
          </Select>
        </Field>
      </div>
      {resolution === "priced" && !priceLineAvailable ? <div className="mt-2 text-xs font-semibold leading-5 text-red-700">Add a valid price-book cost line below using one of: {requirement.suggestedItemTypes.join(", ")}.</div> : null}
    </div>
  );
}

export function NewQuotePage() {
  const { business } = useBusiness();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [items, setItems] = useState<PriceBookItem[]>([]);
  const [purchaseRules, setPurchaseRules] = useState<MaterialPurchaseRule[]>([]);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [settings, setSettings] = useState<PricingSettings | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [jobId, setJobId] = useState(searchParams.get("job") ?? "");
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [measurements, setMeasurements] = useState<Measurements>(EMPTY_MEASUREMENTS);
  const [overridePhysicalFactors, setOverridePhysicalFactors] = useState(false);
  const [quantities, setQuantities] = useState<PavingQuantityResult | null>(null);
  const [quantitiesConfirmed, setQuantitiesConfirmed] = useState(false);
  const [paverSupplyMethod, setPaverSupplyMethod] = useState<MaterialSupplyMethod>("business");
  const [roadbaseSupplyMethod, setRoadbaseSupplyMethod] = useState<MaterialSupplyMethod>("business");
  const [beddingSupplyMethod, setBeddingSupplyMethod] = useState<MaterialSupplyMethod>("business");
  const [paverWastePercent, setPaverWastePercent] = useState("");
  const [paverItemId, setPaverItemId] = useState("");
  const [roadbaseItemId, setRoadbaseItemId] = useState("");
  const [beddingItemId, setBeddingItemId] = useState("");
  const [borderEnabled, setBorderEnabled] = useState(false);
  const [borderRunM, setBorderRunM] = useState("");
  const [borderCourseWidthMm, setBorderCourseWidthMm] = useState("");
  const [borderCourses, setBorderCourses] = useState("1");
  const [borderSupplyMethod, setBorderSupplyMethod] = useState<MaterialSupplyMethod>("business");
  const [borderItemId, setBorderItemId] = useState("");
  const [workLines, setWorkLines] = useState<WorkCostLine[]>([newWorkCostLine("work-1")]);
  const [requirementResolution, setRequirementResolution] = useState<Record<string, RequirementResolution>>({});
  const [workConfirmed, setWorkConfirmed] = useState(false);
  const [calculation, setCalculation] = useState<PricingCalculation | null>(null);
  const [customerMessage, setCustomerMessage] = useState("");
  const [assumptions, setAssumptions] = useState("");
  const [exclusions, setExclusions] = useState("");
  const [confirmedIntakeContext, setConfirmedIntakeContext] = useState("");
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
      listMaterialPurchaseRules(business.businessId),
    ]).then(([nextCustomers, nextJobs, nextItems, context, nextPurchaseRules]) => {
      setCustomers(nextCustomers.filter((customer) => customer.status === "active"));
      setJobs(nextJobs);
      setItems(nextItems);
      setPurchaseRules(nextPurchaseRules);
      setProfile(context.profile);
      setSettings(context.settings);
      const defaultFactors = {
        roadbaseOrderFactor: basisPointsToMultiplier(context.settings.base_order_factor_basis_points),
        roadbaseDensity: String(context.settings.base_loose_density_t_per_m3),
        beddingOrderFactor: basisPointsToMultiplier(context.settings.bedding_order_factor_basis_points),
      };
      setMeasurements((current) => ({ ...current, ...defaultFactors }));
      const requestedJob = nextJobs.find((job) => job.id === (searchParams.get("job") ?? ""));
      if (!requestedJob) return;

      setJobId(requestedJob.id);
      setCustomerId(requestedJob.customer_id);
      const contextKey = `quickquote:context:${requestedJob.id}`;
      const storedContext = sessionStorage.getItem(contextKey) ?? "";
      if (storedContext) setConfirmedIntakeContext(storedContext);

      if (searchParams.get("intake") !== "1") return;
      const key = `quickquote:intake:${requestedJob.id}`;
      const raw = sessionStorage.getItem(key);
      if (!raw) return;

      try {
        const draft = JSON.parse(raw) as IntakeDraft;
        const requestedService = draft.serviceType ?? "";
        const nextService = SERVICE_TYPES.includes(requestedService) ? requestedService : SERVICE_TYPES[0];
        const intakeContext = [draft.description?.trim(), draft.notes?.trim()].filter(Boolean).join("\n");
        setServiceType(nextService);
        setMeasurements({
          ...EMPTY_MEASUREMENTS,
          ...defaultFactors,
          areaM2: draft.areaM2?.trim() || "",
          existingPaversRemovalAreaM2: draft.existingPaversRemovalAreaM2?.trim() || "",
          excavationAreaM2: draft.excavationAreaM2?.trim() || "",
          excavationDepthMm: draft.excavationDepthMm?.trim() || "0",
          baseDepthMm: draft.baseDepthMm?.trim() || "0",
          beddingDepthMm: draft.beddingDepthMm?.trim() || "0",
          edgingM: draft.edgingM?.trim() || "0",
        });
        setConfirmedIntakeContext(intakeContext);
        sessionStorage.setItem(contextKey, intakeContext);
        const inferredSupply = inferPaverSupplyMethod(intakeContext);
        if (inferredSupply) setPaverSupplyMethod(inferredSupply);
        const inferredWaste = inferExplicitWastePercent(intakeContext);
        if (inferredWaste) setPaverWastePercent(inferredWaste);
        if (/\bborder\b/i.test(intakeContext)) setBorderEnabled(true);

        // Safe material matching can choose only an already-approved price-book item.
        // Ambiguous matches remain blank for estimator review.
        const paverTarget = inferPaverMaterialName(intakeContext);
        const baseTarget = inferMaterialName(intakeContext, "base");
        const beddingTarget = inferMaterialName(intakeContext, "bedding");
        const paverMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && (item.unit_code === "m2" || (item.unit_code === "each" && /paver|pave|flagstone/i.test(item.item_name)))), paverTarget, "paver");
        const baseMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && item.unit_code === "tonne"), baseTarget, "base");
        const beddingMatch = findApprovedMaterialMatch(nextItems.filter((item) => item.item_type === "material" && item.unit_code === "m3"), beddingTarget, "bedding");
        if (paverMatch.itemId) setPaverItemId(paverMatch.itemId);
        if (baseMatch.itemId) setRoadbaseItemId(baseMatch.itemId);
        if (beddingMatch.itemId) setBeddingItemId(beddingMatch.itemId);

        setCustomerMessage(`${nextService} quote for ${requestedJob.label}.`);
        setStep(1);
      } catch {
        setError("AI intake could not be restored. Re-enter the measurements manually.");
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
    setCalculation(null);
  }, [borderEnabled, borderRunM, borderCourseWidthMm, borderCourses, borderSupplyMethod, borderItemId, paverSupplyMethod, paverItemId, roadbaseSupplyMethod, roadbaseItemId, beddingSupplyMethod, beddingItemId]);

  useEffect(() => {
    setWorkConfirmed(false);
    setCalculation(null);
  }, [workLines, requirementResolution]);

  useEffect(() => {
    const job = jobs.find((item) => item.id === jobId);
    if (job) setCustomerId(job.customer_id);
  }, [jobId, jobs]);

  useEffect(() => {
    const job = jobs.find((item) => item.id === jobId);
    if (job && !customerMessage) setCustomerMessage(`${serviceType} quote for ${job.label}.`);
  }, [jobId, serviceType, jobs, customerMessage]);

  const selectedJob = jobs.find((job) => job.id === jobId);
  const filteredJobs = customerId ? jobs.filter((job) => job.customer_id === customerId) : jobs;
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const pavers = items.filter((item) => item.item_type === "material" && (item.unit_code === "m2" || (item.unit_code === "each" && /paver|pave|flagstone/i.test(item.item_name))));
  const baseMaterials = items.filter((item) => item.item_type === "material" && item.unit_code === "tonne");
  const bedding = items.filter((item) => item.item_type === "material" && item.unit_code === "m3");
  const edgeSandItem = items.find((item) => item.item_code === "PAV-EDGE-SAND-01") ?? null;
  const edgeCementItem = items.find((item) => item.item_code === "PAV-EDGE-CEM-01") ?? null;
  const workItems = useMemo(() => items.filter((item) => NON_MATERIAL_TYPES.has(item.item_type)).sort((left, right) => `${left.item_type}:${left.item_name}`.localeCompare(`${right.item_type}:${right.item_name}`)), [items]);

  const operationalContext = [confirmedIntakeContext, selectedJob?.description, selectedJob?.site_notes].filter(Boolean).join("\n");
  const operationalRequirements = useMemo(() => detectOperationalRequirements(operationalContext), [operationalContext]);
  const baseMaterialName = inferMaterialName(operationalContext, "base");
  const beddingMaterialName = inferMaterialName(operationalContext, "bedding");
  const paverMaterialName = inferPaverMaterialName(operationalContext);
  const paverMatch = useMemo(() => findApprovedMaterialMatch(pavers, paverMaterialName, "paver"), [items, paverMaterialName]);
  const selectedPaver = itemById.get(paverItemId) ?? null;
  const selectedBorderPaver = itemById.get(borderItemId) ?? null;
  const borderCalculation = useMemo(() => {
    if (!quantities || !borderEnabled) return { plan: null as PaverBorderPlan | null, error: null as string | null };
    if (!borderRunM.trim() || !borderCourseWidthMm.trim() || !borderCourses.trim()) return { plan: null as PaverBorderPlan | null, error: null as string | null };
    try {
      return { plan: calculatePaverBorderPlan(quantities.pavingAreaM2, borderRunM, borderCourseWidthMm, borderCourses), error: null as string | null };
    } catch (cause) {
      return { plan: null as PaverBorderPlan | null, error: cause instanceof Error ? cause.message : "Border course is invalid" };
    }
  }, [quantities, borderEnabled, borderRunM, borderCourseWidthMm, borderCourses]);
  const borderPlan = borderCalculation.plan;
  const mainPaverAreaM2 = borderPlan?.mainFieldAreaM2 ?? quantities?.pavingAreaM2 ?? "";
  const paverPurchaseRule = useMemo(() => purchaseRules.find((rule) => rule.item_id === paverItemId && rule.price_book_version_number === selectedPaver?.current_version) ?? null, [purchaseRules, paverItemId, selectedPaver?.current_version]);
  const paverPurchasePlan = useMemo(() => {
    if (!quantities || paverSupplyMethod !== "business" || !paverPurchaseRule) return null;
    return calculatePaverPurchasePlan(mainPaverAreaM2, paverPurchaseRule);
  }, [quantities, paverSupplyMethod, paverPurchaseRule, mainPaverAreaM2]);
  const borderPurchaseRule = useMemo(() => purchaseRules.find((rule) => rule.item_id === borderItemId && rule.price_book_version_number === selectedBorderPaver?.current_version) ?? null, [purchaseRules, borderItemId, selectedBorderPaver?.current_version]);
  const borderPurchasePlan = useMemo(() => {
    if (!borderPlan || borderSupplyMethod !== "business" || !borderPurchaseRule) return null;
    return calculatePaverPurchasePlan(borderPlan.borderAreaM2, borderPurchaseRule);
  }, [borderPlan, borderSupplyMethod, borderPurchaseRule]);
  const baseMatch = useMemo(() => findApprovedMaterialMatch(baseMaterials, baseMaterialName, "base"), [items, baseMaterialName]);
  const beddingMatch = useMemo(() => findApprovedMaterialMatch(bedding, beddingMaterialName, "bedding"), [items, beddingMaterialName]);
  const edgeHaunching = useMemo(() => {
    if (!quantities || !settings || !isPositive(quantities.edgingM)) return null;
    return calculateEdgingHaunchingQuantities(quantities.edgingM, {
      sandShovelsPer10m: String(settings.edging_sand_shovels_per_10m),
      shovelLitres: String(settings.edging_shovel_litres),
      cementBagsPer10m: String(settings.edging_cement_bags_per_10m),
      cementBagKg: String(settings.edging_cement_bag_kg),
    });
  }, [quantities, settings]);
  const supplierPriceReference = useMemo(() => formatSupplierPriceReference(extractSupplierPriceReference(operationalContext)), [operationalContext]);

  const customerPaverOrder = useMemo(() => {
    if (!quantities || paverSupplyMethod !== "customer") return { quantity: null as string | null, error: null as string | null };
    if (!paverWastePercent.trim()) return { quantity: mainPaverAreaM2, error: null as string | null };
    try {
      return {
        quantity: calculateQuantityWithWasteBasisPoints(mainPaverAreaM2, percentToBasisPoints(paverWastePercent, "Customer paver waste")),
        error: null as string | null,
      };
    } catch (cause) {
      return { quantity: null, error: cause instanceof Error ? cause.message : "Customer paver waste is invalid" };
    }
  }, [quantities, paverSupplyMethod, paverWastePercent, mainPaverAreaM2]);

  function updateMeasurement(key: keyof Measurements, value: string) {
    setMeasurements((current) => ({ ...current, [key]: value }));
  }

  function deriveQuantities() {
    setError(null);
    try {
      const hasBase = isPositive(measurements.baseDepthMm);
      const hasBedding = isPositive(measurements.beddingDepthMm);
      if (measurements.existingPaversRemovalAreaM2.trim() && !isNonNegative(measurements.existingPaversRemovalAreaM2)) throw new Error("Existing paver removal area must be zero or a positive square-metre value");
      if (measurements.excavationAreaM2.trim() && !isNonNegative(measurements.excavationAreaM2)) throw new Error("Excavation area must be zero or a positive square-metre value");
      if (hasBase && !measurements.roadbaseOrderFactor.trim()) throw new Error("Set the business base material order factor in Settings");
      if (hasBase && !measurements.roadbaseDensity.trim()) throw new Error("Set the business base material loose density in Settings");
      if (hasBedding && !measurements.beddingOrderFactor.trim()) throw new Error("Set the business bedding material order factor in Settings");

      const next = calculatePavingQuantities({
        areaM2: measurements.areaM2,
        excavationAreaM2: measurements.excavationAreaM2.trim() || undefined,
        excavationDepthMm: measurements.excavationDepthMm || "0",
        baseDepthMm: measurements.baseDepthMm || "0",
        beddingDepthMm: measurements.beddingDepthMm || "0",
        edgingM: measurements.edgingM || "0",
        factors: {
          roadbaseCompactionFactorBasisPoints: hasBase ? factorToBasisPoints(measurements.roadbaseOrderFactor, "Base material order factor") : 10_000,
          roadbaseLooseDensityTonnesPerM3: hasBase ? measurements.roadbaseDensity : "1",
          beddingCompactionFactorBasisPoints: hasBedding ? factorToBasisPoints(measurements.beddingOrderFactor, "Bedding material order factor") : 10_000,
        },
      });
      setQuantities(next);
    } catch (cause) {
      setQuantities(null);
      setQuantitiesConfirmed(false);
      setError(cause instanceof Error ? cause.message : "Measurements are invalid");
    }
  }

  function makeLine(itemId: string, quantity: string, lineId: string, defaultMarkupBasisPoints: number): PricingLineInput {
    const item = itemById.get(itemId);
    if (!item) throw new Error(`Select an approved ${lineId} price-book item`);
    return priceBookLine(item, quantity, lineId, defaultMarkupBasisPoints);
  }

  function buildLines(): PricingLineInput[] {
    if (!settings || !quantities || !quantitiesConfirmed) throw new Error("Confirmed quantities are required before pricing");
    const lines: PricingLineInput[] = [];
    if (borderEnabled && !borderPlan) throw new Error(borderCalculation.error ?? "Enter and confirm the border run, course width and course count before pricing");
    if (shouldPriceMaterial(paverSupplyMethod)) {
      const paverItem = itemById.get(paverItemId);
      if (!paverItem) throw new Error("Select an approved paver price-book item");
      if (paverItem.unit_code === "each") {
        if (!paverPurchasePlan) throw new Error("This paver pack item needs an approved full-pack purchasing rule before pricing");
        lines.push(makeLine(paverItemId, paverPurchasePlan.packs, "pavers-main", settings.default_markup_basis_points));
      } else {
        lines.push(makeLine(paverItemId, mainPaverAreaM2, "pavers-main", settings.default_markup_basis_points));
      }
    }
    if (borderEnabled && borderPlan && shouldPriceMaterial(borderSupplyMethod)) {
      const borderItem = itemById.get(borderItemId);
      if (!borderItem) throw new Error("Select an approved border paver price-book item");
      if (borderItem.unit_code === "each") {
        if (!borderPurchasePlan) throw new Error("This border paver pack item needs an approved full-pack purchasing rule before pricing");
        lines.push(makeLine(borderItemId, borderPurchasePlan.packs, "pavers-border", settings.default_markup_basis_points));
      } else {
        lines.push(makeLine(borderItemId, borderPlan.borderAreaM2, "pavers-border", settings.default_markup_basis_points));
      }
    }
    if (isPositive(quantities.roadbaseTonnes) && shouldPriceMaterial(roadbaseSupplyMethod)) lines.push(makeLine(roadbaseItemId, quantities.roadbaseTonnes, "base-material", settings.default_markup_basis_points));
    if (isPositive(quantities.beddingSandOrderVolumeM3) && shouldPriceMaterial(beddingSupplyMethod)) lines.push(makeLine(beddingItemId, quantities.beddingSandOrderVolumeM3, "bedding", settings.default_markup_basis_points));
    if (edgeHaunching) {
      if (!edgeSandItem || !edgeCementItem) throw new Error("Approved edge-haunching sand and cement items are required before pricing");
      lines.push(makeLine(edgeSandItem.id, edgeHaunching.brickiesSandM3, "edge-haunching-sand", settings.default_markup_basis_points));
      lines.push(makeLine(edgeCementItem.id, edgeHaunching.cementBags, "edge-haunching-cement", settings.default_markup_basis_points));
    }

    workLines.forEach((line, index) => {
      if (!line.itemId && !line.quantity.trim()) return;
      if (!line.itemId || !isPositive(line.quantity)) throw new Error(`Complete Step 4 cost line ${index + 1} with an approved item and positive quantity`);
      lines.push(makeLine(line.itemId, line.quantity, `work-${index + 1}`, settings.default_markup_basis_points));
    });
    return lines;
  }

  function materialAuditNotes(): string[] {
    if (!quantities) return [];
    const notes: string[] = [];
    if (supplierPriceReference) notes.push(`Supplier price reference captured from estimator: ${supplierPriceReference}. Reference only; approved price-book pricing remains authoritative.`);
    if (borderPlan) {
      notes.push(`Paver border split: total ${borderPlan.totalAreaM2} m²; confirmed border run ${borderPlan.borderRunM} m centreline x ${borderPlan.courseWidthMm} mm x ${borderPlan.courses} course(s) = ${borderPlan.borderAreaM2} m² border; ${borderPlan.mainFieldAreaM2} m² main field.`);
      if (!shouldPriceMaterial(borderSupplyMethod)) notes.push(`Border pavers: ${materialSupplyLabel(borderSupplyMethod)}; measured ${borderPlan.borderAreaM2} m²; no QuickQuote material supply charge.`);
      if (borderPurchasePlan) notes.push(`Border paver full-pack purchase: measured ${borderPurchasePlan.measuredAreaM2} m²; waste ${(borderPurchasePlan.wasteBasisPoints / 100).toFixed(0)}%; target ${borderPurchasePlan.targetAreaM2} m²; ${borderPurchasePlan.packs} full packs; supplied coverage ${borderPurchasePlan.suppliedAreaM2} m².`);
    }
    if (paverPurchasePlan) notes.push(`Main-field paver full-pack purchase: measured ${paverPurchasePlan.measuredAreaM2} m²; waste ${(paverPurchasePlan.wasteBasisPoints / 100).toFixed(0)}%; target ${paverPurchasePlan.targetAreaM2} m²; ${paverPurchasePlan.packs} full packs; supplied coverage ${paverPurchasePlan.suppliedAreaM2} m².`);
    if (!shouldPriceMaterial(paverSupplyMethod)) {
      const wasteText = paverSupplyMethod === "customer" && paverWastePercent.trim() && customerPaverOrder.quantity
        ? `; confirmed waste ${paverWastePercent}% => ${customerPaverOrder.quantity} m² customer order guidance`
        : "";
      notes.push(`Main-field pavers: ${materialSupplyLabel(paverSupplyMethod)}; measured ${mainPaverAreaM2} m²${wasteText}; no QuickQuote material supply charge.`);
    }
    if (isPositive(quantities.roadbaseTonnes) && !shouldPriceMaterial(roadbaseSupplyMethod)) notes.push(`${baseMaterialName}: ${materialSupplyLabel(roadbaseSupplyMethod)}; ${quantities.roadbaseTonnes} t; no QuickQuote material supply charge.`);
    if (isPositive(quantities.beddingSandOrderVolumeM3) && !shouldPriceMaterial(beddingSupplyMethod)) notes.push(`${beddingMaterialName}: ${materialSupplyLabel(beddingSupplyMethod)}; ${quantities.beddingSandOrderVolumeM3} m³; no QuickQuote material supply charge.`);
    if (edgeHaunching) notes.push(`Edge haunching recipe: ${edgeHaunching.edgingM} m => ${edgeHaunching.brickiesSandShovels} shovels / ${edgeHaunching.brickiesSandLitres} L (${edgeHaunching.brickiesSandM3} m³) brickies sand + ${edgeHaunching.cementBags} x ${settings?.edging_cement_bag_kg ?? 20}kg grey cement bags (${edgeHaunching.cementKg} kg consumed).`);
    return notes;
  }

  function operationalAuditNotes(): string[] {
    return operationalRequirements.map((requirement) => {
      const resolution = requirementResolution[requirement.kind] ?? "pending";
      return `Operational requirement - ${requirement.label}: ${resolution}. ${requirement.detail}`;
    });
  }

  function requirementPriceLineAvailable(requirement: OperationalRequirement): boolean {
    return workLines.some((line) => {
      if (!line.itemId || !isPositive(line.quantity)) return false;
      const item = itemById.get(line.itemId);
      return Boolean(item && requirement.suggestedItemTypes.includes(item.item_type as never));
    });
  }

  const requirementsReady = operationalRequirements.every((requirement) => {
    const resolution = requirementResolution[requirement.kind] ?? "pending";
    if (resolution === "pending") return false;
    if (resolution === "priced") return requirementPriceLineAvailable(requirement);
    return true;
  });

  async function priceQuote() {
    if (!business || !profile || !settings) return;
    setBusy(true);
    setError(null);
    try {
      if (!workCostLinesReady(workLines)) throw new Error("Complete or remove every Step 4 cost line before pricing");
      if (!requirementsReady) throw new Error("Resolve every detected operational requirement before pricing");
      if (!workConfirmed) throw new Error("Confirm the Step 4 operational quantities before pricing");
      const input = buildPricingInput({
        businessId: business.businessId,
        gstRegistered: profile.gst_registered,
        gstRateBasisPoints: profile.gst_rate_basis_points,
        defaultMarkupBasisPoints: settings.default_markup_basis_points,
        depositBasisPoints: settings.material_deposit_basis_points,
        lines: buildLines(),
      });
      const result = await calculateQuote(input);
      if (result.calculationVersion !== "pricing-v2") throw new Error("Pricing engine version mismatch. Quote creation stopped");
      const scopeDraft = buildCustomerScopeDraft({
        serviceType,
        areaM2: quantities?.pavingAreaM2 ?? measurements.areaM2,
        existingPaversRemovalAreaM2: measurements.existingPaversRemovalAreaM2,
        excavationAreaM2: quantities?.excavationAreaM2 ?? measurements.excavationAreaM2,
        excavationDepthMm: measurements.excavationDepthMm,
        baseDepthMm: measurements.baseDepthMm,
        beddingDepthMm: measurements.beddingDepthMm,
        edgingM: quantities?.edgingM ?? measurements.edgingM,
        baseMaterialName,
        beddingMaterialName,
        paverMaterialName: selectedPaver?.item_name ?? paverMaterialName,
        paverWasteBasisPoints: paverPurchaseRule?.waste_basis_points ?? selectedPaver?.default_waste_basis_points ?? settings.default_paver_waste_basis_points,
        operationalContext,
      });
      const borderScope = borderPlan ? ` Includes a ${borderPlan.courses}-course border / feature course over ${borderPlan.borderRunM} m run (${borderPlan.borderAreaM2} m²) using ${selectedBorderPaver?.item_name ?? "the confirmed border paver"}.` : "";
      const genericMessage = `${serviceType} quote for ${selectedJob?.label ?? "this job"}.`;
      setCustomerMessage((current) => !current.trim() || current.trim() === genericMessage ? `${scopeDraft.message}${borderScope}` : current);
      setAssumptions((current) => current.trim() ? current : scopeDraft.assumptions.join("\n"));
      setExclusions((current) => current.trim() ? current : scopeDraft.exclusions.join("\n"));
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
    setBusy(true);
    setError(null);
    try {
      const result = await createQuoteVersion({
        businessId: business.businessId,
        customerId,
        jobId: selectedJob.id,
        calculation,
        customerMessage: customerMessage.trim() || `${serviceType} quote for ${selectedJob.label}.`,
        assumptions: splitLines(assumptions),
        exclusions: splitLines(exclusions),
        internalNotes: [
          `Service template: ${serviceType}`,
          `Confirmed scope areas: paving ${measurements.areaM2} m²; existing-paver removal ${measurements.existingPaversRemovalAreaM2 ? `${measurements.existingPaversRemovalAreaM2} m²` : (/remove\s+and\s+replace/i.test(serviceType) ? `${measurements.areaM2} m²` : "not applicable")}; excavation ${measurements.excavationAreaM2 || measurements.areaM2} m².`,
          `Quantity defaults: base order ${measurements.roadbaseOrderFactor}x, base loose density ${measurements.roadbaseDensity} t/m³, bedding order ${measurements.beddingOrderFactor}x${overridePhysicalFactors ? " (job override)" : " (business defaults)"}.`,
          ...materialAuditNotes(),
          ...operationalAuditNotes(),
          ...(confirmedIntakeContext ? [`Confirmed intake context: ${confirmedIntakeContext}`] : []),
        ],
        confirmationItems: ["Site quantities confirmed by estimator", "Material supply methods confirmed by estimator", ...(borderPlan ? ["Border run, course width and border material confirmed by estimator"] : []), "Operational requirements and Step 4 quantities confirmed by estimator"],
        paymentTerms: profile.payment_terms,
        validUntil: addDaysIso(profile.default_quote_valid_days),
      });
      sessionStorage.removeItem(`quickquote:intake:${selectedJob.id}`);
      sessionStorage.removeItem(`quickquote:context:${selectedJob.id}`);
      navigate(`/quotes/${result.quoteId}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Quote could not be saved");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Page><LoadingBlock label="Loading quote workspace…" /></Page>;

  const needsRoadbase = Boolean(quantities && isPositive(quantities.roadbaseTonnes));
  const needsBedding = Boolean(quantities && isPositive(quantities.beddingSandOrderVolumeM3));
  const needsEdging = Boolean(quantities && isPositive(quantities.edgingM));
  const confirmedMaterialSelectionReady = (match: ApprovedMaterialMatch, itemId: string, supplyMethod: MaterialSupplyMethod, required: boolean) => {
    if (!materialRequirementReady({ required, supplyMethod, itemId })) return false;
    if (!required || supplyMethod !== "business") return true;
    if (/^(pavers?|base material|bedding material)$/i.test(match.target.trim())) return Boolean(itemId);
    return Boolean(match.itemId && itemId === match.itemId);
  };
  const borderReady = !borderEnabled || Boolean(
    borderPlan
    && !borderCalculation.error
    && materialRequirementReady({ required: true, supplyMethod: borderSupplyMethod, itemId: borderItemId })
    && (!selectedBorderPaver || selectedBorderPaver.unit_code !== "each" || Boolean(borderPurchasePlan))
  );
  const materialsReady = Boolean(
    quantities
    && !customerPaverOrder.error
    && confirmedMaterialSelectionReady(paverMatch, paverItemId, paverSupplyMethod, true)
    && confirmedMaterialSelectionReady(baseMatch, roadbaseItemId, roadbaseSupplyMethod, needsRoadbase)
    && confirmedMaterialSelectionReady(beddingMatch, beddingItemId, beddingSupplyMethod, needsBedding)
    && (!selectedPaver || selectedPaver.unit_code !== "each" || Boolean(paverPurchasePlan))
    && borderReady
    && (!needsEdging || Boolean(edgeHaunching && edgeSandItem && edgeCementItem))
  );
  const step4Ready = workCostLinesReady(workLines) && requirementsReady && workConfirmed;

  return (
    <Page>
      <PageHeader title="New Quote" description="Paving quantities first. Deterministic pricing second." />
      {error ? <ErrorBanner message={error} /> : null}
      <div className="mb-5 grid grid-cols-5 gap-1">
        {STEPS.map((label, index) => (
          <button key={label} type="button" onClick={() => index <= step && setStep(index)} className={`rounded-lg px-1 py-2 text-[10px] font-semibold sm:text-xs ${index === step ? "bg-slate-950 text-white" : index < step ? "bg-slate-200 text-slate-800" : "bg-white text-slate-400"}`}>
            {index + 1}. {label}
          </button>
        ))}
      </div>

      {step === 0 ? <div className="space-y-4">
        {customers.length === 0 ? <EmptyState title="Create a customer first" body="A quote must belong to a business customer and job." /> : <Card className="space-y-4">
          <Field label="Customer"><Select value={customerId} onChange={(event) => { setCustomerId(event.target.value); setJobId(""); }}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}</Select></Field>
          <Field label="Job"><Select value={jobId} onChange={(event) => setJobId(event.target.value)} disabled={!customerId}><option value="">Select job</option>{filteredJobs.map((job) => <option key={job.id} value={job.id}>{job.label}</option>)}</Select></Field>
          <Field label="Paving template"><Select value={serviceType} onChange={(event) => setServiceType(event.target.value)}>{SERVICE_TYPES.map((value) => <option key={value}>{value}</option>)}</Select></Field>
        </Card>}
        <div className="flex items-center justify-between"><Link to="/customers/new" className="text-sm font-semibold text-slate-600 underline">Add customer</Link>{customerId ? <Link to={`/customers/${customerId}/jobs/new`} className="text-sm font-semibold text-slate-600 underline">Add job</Link> : null}</div>
        <Button className="w-full" disabled={!customerId || !jobId} onClick={() => setStep(1)}>Measurements <ChevronRight size={17} className="ml-1 inline" /></Button>
      </div> : null}

      {step === 1 ? <div className="space-y-4">
        {searchParams.get("intake") === "1" ? <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-5 text-emerald-800"><Check size={16} className="mt-0.5 shrink-0" /> Confirmed intake has prefilled the measured fields. Saved business quantity defaults are applied automatically.</div> : null}
        <Card className="space-y-4">
          <div><h2 className="font-semibold text-slate-950">Measured site quantities</h2><p className="mt-1 text-sm leading-6 text-slate-500">Confirm the job measurements. QuickQuote uses your saved business calculation defaults unless this job needs an override.</p></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Paving area m²"><Input inputMode="decimal" value={measurements.areaM2} onChange={(event) => updateMeasurement("areaM2", event.target.value)} /></Field><Field label="Edging m"><Input inputMode="decimal" value={measurements.edgingM} onChange={(event) => updateMeasurement("edgingM", event.target.value)} /></Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Existing paver removal m²" hint="Enter 0 for none. Leave blank only when removal covers the full paving area."><Input inputMode="decimal" value={measurements.existingPaversRemovalAreaM2} onChange={(event) => updateMeasurement("existingPaversRemovalAreaM2", event.target.value)} /></Field><Field label="Excavation area m²" hint="Enter 0 for none. Leave blank only when excavation covers the full paving area."><Input inputMode="decimal" value={measurements.excavationAreaM2} onChange={(event) => updateMeasurement("excavationAreaM2", event.target.value)} /></Field></div>
          <div className="grid grid-cols-3 gap-2"><Field label="Excav. mm"><Input inputMode="decimal" value={measurements.excavationDepthMm} onChange={(event) => updateMeasurement("excavationDepthMm", event.target.value)} /></Field><Field label="Base mm"><Input inputMode="decimal" value={measurements.baseDepthMm} onChange={(event) => updateMeasurement("baseDepthMm", event.target.value)} /></Field><Field label="Bedding mm"><Input inputMode="decimal" value={measurements.beddingDepthMm} onChange={(event) => updateMeasurement("beddingDepthMm", event.target.value)} /></Field></div>
          {(isPositive(measurements.baseDepthMm) || isPositive(measurements.beddingDepthMm)) ? <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-start justify-between gap-3"><div><div className="text-sm font-semibold text-slate-950">Calculation defaults</div><div className="mt-1 text-xs leading-5 text-slate-500">Saved once for the business. These are not re-entered on every quote.</div></div><Link to="/settings" className="text-xs font-semibold text-slate-600 underline">Settings</Link></div>
            <div className="mt-3 space-y-1.5 text-xs text-slate-700">
              {isPositive(measurements.baseDepthMm) ? <div><strong>{baseMaterialName}:</strong> order {measurements.roadbaseOrderFactor}× compacted volume · loose density {measurements.roadbaseDensity} t/m³</div> : null}
              {isPositive(measurements.beddingDepthMm) ? <div><strong>{beddingMaterialName}:</strong> order {measurements.beddingOrderFactor}× compacted volume</div> : null}
            </div>
            <label className="mt-3 flex items-start gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={overridePhysicalFactors} onChange={(event) => setOverridePhysicalFactors(event.target.checked)} /> Override defaults for this quote</label>
            {overridePhysicalFactors ? <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
              {isPositive(measurements.baseDepthMm) ? <><Field label="Base material order factor" hint="Multiplier applied to compacted base volume"><Input inputMode="decimal" value={measurements.roadbaseOrderFactor} onChange={(event) => updateMeasurement("roadbaseOrderFactor", event.target.value)} /></Field><Field label="Base material loose density t/m³"><Input inputMode="decimal" value={measurements.roadbaseDensity} onChange={(event) => updateMeasurement("roadbaseDensity", event.target.value)} /></Field></> : null}
              {isPositive(measurements.beddingDepthMm) ? <Field label="Bedding material order factor" hint="Multiplier applied to compacted bedding volume"><Input inputMode="decimal" value={measurements.beddingOrderFactor} onChange={(event) => updateMeasurement("beddingOrderFactor", event.target.value)} /></Field> : null}
            </div> : null}
          </div> : null}
          <Button type="button" variant="secondary" className="w-full" onClick={deriveQuantities}><Calculator size={17} className="mr-2 inline" /> Calculate physical quantities</Button>
        </Card>
        {quantities ? <Card><h3 className="font-semibold text-slate-950">Calculated quantities</h3><dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">{[["Paving", `${quantities.pavingAreaM2} m²`],...(/remove\s+and\s+replace/i.test(serviceType) || isPositive(measurements.existingPaversRemovalAreaM2) ? [["Existing paver removal", `${measurements.existingPaversRemovalAreaM2 || quantities.pavingAreaM2} m²`]] : []),["Excavation", `${quantities.excavationVolumeM3} m³ · ${quantities.excavationAreaM2} m² at ${measurements.excavationDepthMm || "0"} mm`],[baseMaterialName, `${formatMaterialQuantity(quantities.roadbaseTonnes)} t`],[beddingMaterialName, `${formatMaterialQuantity(quantities.beddingSandOrderVolumeM3)} m³`],["Edging", `${quantities.edgingM} m`]].map(([name, value]) => <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="mt-0.5 font-semibold text-slate-900">{value}</dd></div>)}</dl><label className="mt-5 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={quantitiesConfirmed} onChange={(event) => setQuantitiesConfirmed(event.target.checked)} /><span><strong className="block text-slate-900">I confirm these site quantities</strong><span className="mt-1 block text-xs leading-5 text-slate-500">Paving, existing-paver removal and excavation areas remain separate. Paver waste and full-pack rounding are resolved in Materials. Base and bedding order factors are already included in these quantities.</span></span></label></Card> : null}
        <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(0)}><ChevronLeft size={17} className="mr-1 inline" /> Back</Button><Button className="flex-1" disabled={!quantities || !quantitiesConfirmed} onClick={() => setStep(2)}>Materials <ChevronRight size={17} className="ml-1 inline" /></Button></div>
      </div> : null}

      {step === 2 && quantities ? <div className="space-y-4">
        <Card className="space-y-4">
          <div><h2 className="font-semibold text-slate-950">Material supply</h2><p className="mt-1 text-sm leading-6 text-slate-500">Only business-supplied materials require an approved price-book item. Customer-supplied, included or excluded materials keep their measured quantity but add no material supply price.</p></div>
          <MaterialSupplyRow label={`${borderPlan ? "Main field pavers" : "Pavers"} · ${formatMaterialQuantity(mainPaverAreaM2)} m²`} supplyMethod={paverSupplyMethod} onSupplyMethodChange={(value) => { setPaverSupplyMethod(value); if (value !== "business") setPaverItemId(""); }} itemId={paverItemId} onItemChange={setPaverItemId} items={pavers} match={paverMatch} supplierReference={supplierPriceReference} />
          {paverSupplyMethod === "business" && !paverMatch.itemId && !/^(pavers?)$/i.test(paverMaterialName) ? <MissingMaterialApproval materialName={paverMaterialName} unitCode="m2" defaultWasteBasisPoints={settings?.default_paver_waste_basis_points ?? 500} onAdded={async (itemId) => { if (!business) return; const nextItems = await listPriceBookItems(business.businessId); setItems(nextItems); setPaverItemId(itemId); }} /> : null}
          {paverPurchasePlan ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-900"><strong>Main-field full-pack purchase:</strong> {paverPurchasePlan.packs} packs · {formatMaterialQuantity(paverPurchasePlan.targetAreaM2)} m² target after {(paverPurchasePlan.wasteBasisPoints / 100).toFixed(0)}% waste · {formatMaterialQuantity(paverPurchasePlan.suppliedAreaM2)} m² supplied coverage. Pricing uses the approved per-pack price-book rate.</div> : selectedPaver?.unit_code === "each" && paverSupplyMethod === "business" ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">This pack-priced paver item is missing its approved full-pack purchasing rule.</div> : null}
          {paverSupplyMethod === "customer" ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><Field label="Customer paver waste %" hint="Optional. This is order guidance only and is not passed to the pricing engine."><Input inputMode="decimal" value={paverWastePercent} onChange={(event) => setPaverWastePercent(event.target.value)} placeholder="e.g. 7" /></Field>{customerPaverOrder.error ? <div className="mt-2 text-xs font-semibold text-red-700">{customerPaverOrder.error}</div> : <div className="mt-2 text-xs leading-5 text-amber-900">Customer main-field paver quantity: <strong>{customerPaverOrder.quantity ?? mainPaverAreaM2} m²</strong>{paverWastePercent.trim() ? ` including ${paverWastePercent}% waste` : " before any waste allowance"}. Material supply charge remains $0.</div>}</div> : null}

          <div className="space-y-3 rounded-xl border border-slate-200 p-3">
            <label className="flex items-start gap-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={borderEnabled} onChange={(event) => { const checked = event.target.checked; setBorderEnabled(checked); if (!checked) { setBorderRunM(""); setBorderCourseWidthMm(""); setBorderCourses("1"); setBorderItemId(""); } }} /><span><strong className="block text-slate-950">Border / feature course</strong><span className="mt-1 block text-xs leading-5 text-slate-500">Use a contractor-confirmed border course centreline run. QuickQuote converts linear metres to area and subtracts that area from the main paving field so it is never double-counted.</span></span></label>
            {borderEnabled ? <>
              <div className="grid grid-cols-3 gap-2"><Field label="Border run m" hint="Course centreline"><Input inputMode="decimal" value={borderRunM} onChange={(event) => setBorderRunM(event.target.value)} placeholder="e.g. 22.18" /></Field><Field label="Course width mm"><Input inputMode="decimal" value={borderCourseWidthMm} onChange={(event) => setBorderCourseWidthMm(event.target.value)} placeholder="190" /></Field><Field label="Courses"><Input inputMode="numeric" value={borderCourses} onChange={(event) => setBorderCourses(event.target.value)} /></Field></div>
              {borderCalculation.error ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{borderCalculation.error}</div> : borderPlan ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-900"><strong>Deterministic split:</strong> {formatMaterialQuantity(borderPlan.borderRunM)} m × {formatMaterialQuantity(borderPlan.courseWidthMm)} mm × {borderPlan.courses} course(s) = <strong>{formatMaterialQuantity(borderPlan.borderAreaM2)} m² border</strong>. Main field becomes <strong>{formatMaterialQuantity(borderPlan.mainFieldAreaM2)} m²</strong>. Total remains {formatMaterialQuantity(borderPlan.totalAreaM2)} m².</div> : <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">Enter the confirmed border run and course width. Border run is separate from edge-haunching metres.</div>}
              {borderPlan ? <MaterialSupplyRow label={`Border pavers · ${formatMaterialQuantity(borderPlan.borderAreaM2)} m²`} supplyMethod={borderSupplyMethod} onSupplyMethodChange={(value) => { setBorderSupplyMethod(value); if (value !== "business") setBorderItemId(""); }} itemId={borderItemId} onItemChange={setBorderItemId} items={pavers} /> : null}
              {borderPurchasePlan ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-900"><strong>Border full-pack purchase:</strong> {borderPurchasePlan.packs} packs · {formatMaterialQuantity(borderPurchasePlan.targetAreaM2)} m² target after {(borderPurchasePlan.wasteBasisPoints / 100).toFixed(0)}% waste · {formatMaterialQuantity(borderPurchasePlan.suppliedAreaM2)} m² supplied coverage.</div> : selectedBorderPaver?.unit_code === "each" && borderSupplyMethod === "business" ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">This pack-priced border item is missing its approved full-pack purchasing rule.</div> : null}
            </> : null}
          </div>

          {needsRoadbase ? <><MaterialSupplyRow label={`${baseMaterialName} · ${formatMaterialQuantity(quantities.roadbaseTonnes)} t`} supplyMethod={roadbaseSupplyMethod} onSupplyMethodChange={(value) => { setRoadbaseSupplyMethod(value); if (value !== "business") setRoadbaseItemId(""); }} itemId={roadbaseItemId} onItemChange={setRoadbaseItemId} items={baseMaterials} match={baseMatch} />{roadbaseSupplyMethod === "business" && !baseMatch.itemId && !/^base material$/i.test(baseMaterialName) ? <MissingMaterialApproval materialName={baseMaterialName} unitCode="tonne" defaultWasteBasisPoints={0} onAdded={async (itemId) => { if (!business) return; const nextItems = await listPriceBookItems(business.businessId); setItems(nextItems); setRoadbaseItemId(itemId); }} /> : null}</> : null}
          {needsBedding ? <><MaterialSupplyRow label={`${beddingMaterialName} · ${formatMaterialQuantity(quantities.beddingSandOrderVolumeM3)} m³`} supplyMethod={beddingSupplyMethod} onSupplyMethodChange={(value) => { setBeddingSupplyMethod(value); if (value !== "business") setBeddingItemId(""); }} itemId={beddingItemId} onItemChange={setBeddingItemId} items={bedding} match={beddingMatch} />{beddingSupplyMethod === "business" && !beddingMatch.itemId && !/^bedding material$/i.test(beddingMaterialName) ? <MissingMaterialApproval materialName={beddingMaterialName} unitCode="m3" defaultWasteBasisPoints={0} onAdded={async (itemId) => { if (!business) return; const nextItems = await listPriceBookItems(business.businessId); setItems(nextItems); setBeddingItemId(itemId); }} /> : null}</> : null}
          {needsEdging && edgeHaunching ? <div className="space-y-3 rounded-xl border border-slate-200 p-3"><div className="text-sm font-semibold text-slate-950">Edge haunching · {formatMaterialQuantity(edgeHaunching.edgingM)} m</div><div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700"><strong>Edge haunching recipe:</strong> {formatMaterialQuantity(edgeHaunching.brickiesSandShovels)} shovels × {settings?.edging_shovel_litres ?? 6} L = <strong>{formatMaterialQuantity(edgeHaunching.brickiesSandM3, 3)} m³ brickies sand</strong> + <strong>{formatMaterialQuantity(edgeHaunching.cementBags)} × {settings?.edging_cement_bag_kg ?? 20} kg grey cement bag</strong>. Calculated from the saved business recipe; no extra edging waste is added.</div>{edgeSandItem && edgeCementItem ? <div className="space-y-2 text-xs text-slate-600"><div><strong className="text-slate-900">Sand:</strong> {edgeSandItem.item_name} · ${(edgeSandItem.unit_cost_cents_ex_gst / 100).toFixed(2)} ex GST / m³</div><div><strong className="text-slate-900">Cement:</strong> {edgeCementItem.item_name} · ${(edgeCementItem.unit_cost_cents_ex_gst / 100).toFixed(2)} ex GST / bag</div></div> : <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Approved edge-haunching sand/cement price-book items are missing.</div>}</div> : null}
        </Card>
        <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(1)}>Back</Button><Button className="flex-1" disabled={!materialsReady} onClick={() => setStep(3)}>Labour &amp; equipment</Button></div>
      </div> : null}

      {step === 3 ? <div className="space-y-4">
        <Card className="space-y-4">
          <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} /><div><h2 className="font-semibold text-slate-950">Detected operational requirements</h2><p className="mt-1 text-sm leading-6 text-slate-500">AI/text interpretation identifies what the job says. It does not invent labour hours, hire days, skip counts or prices. Resolve each requirement before pricing.</p></div></div>
          {operationalRequirements.length ? <div className="space-y-3">{operationalRequirements.map((requirement) => <RequirementCard key={requirement.kind} requirement={requirement} resolution={requirementResolution[requirement.kind] ?? "pending"} onResolutionChange={(value) => setRequirementResolution((current) => ({ ...current, [requirement.kind]: value }))} priceLineAvailable={requirementPriceLineAvailable(requirement)} />)}</div> : <div className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">No detailed operational requirements were recovered from this quote session. Add the required approved cost lines below and confirm them manually.</div>}
        </Card>

        <Card className="space-y-4">
          <div><h2 className="font-semibold text-slate-950">Approved labour, machinery, disposal & other costs</h2><p className="mt-1 text-sm leading-6 text-slate-500">Add as many cost lines as needed. Every priced line must use an approved business price-book item and a positive estimator-approved quantity.</p></div>
          {workItems.length === 0 ? <EmptyState title="No operational price-book items" body="Add labour, equipment, disposal, subcontractor or fee items to the business price book before pricing this work." /> : null}
          <div className="space-y-3">{workLines.map((line, index) => <WorkCostRow key={line.id} line={line} index={index} items={workItems} onChange={(next) => setWorkLines((current) => current.map((item) => item.id === line.id ? next : item))} onRemove={() => setWorkLines((current) => current.filter((item) => item.id !== line.id))} removable={workLines.length > 1} />)}</div>
          <Button type="button" variant="secondary" className="w-full" onClick={() => setWorkLines((current) => [...current, newWorkCostLine(`work-${crypto.randomUUID()}`)])}><Plus size={17} className="mr-2 inline" /> Add cost line</Button>
          {!workCostLinesReady(workLines) ? <div className="text-xs font-semibold text-red-700">Every used cost line needs both an approved item and a quantity greater than zero.</div> : null}
          {operationalRequirements.length && !requirementsReady ? <div className="text-xs font-semibold leading-5 text-red-700">Resolve every detected requirement. If you choose “Priced”, at least one compatible Step 4 price-book line must be complete.</div> : null}
          <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={workConfirmed} onChange={(event) => setWorkConfirmed(event.target.checked)} disabled={!workCostLinesReady(workLines) || !requirementsReady} /><span><strong className="block text-slate-900">I confirm these operational costs and quantities</strong><span className="mt-1 block text-xs leading-5 text-slate-500">Only approved price-book rates are priced. Detected facts and your requirement resolutions are retained in the quote audit history.</span></span></label>
        </Card>

        <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setStep(2)}>Back</Button><Button className="flex-1" disabled={busy || !step4Ready} onClick={() => void priceQuote()}>{busy ? "Calculating…" : "Calculate price"}</Button></div>
      </div> : null}

      {step === 4 && calculation ? <div className="space-y-4"><Card><div className="flex items-center gap-2"><LockKeyhole size={18} className="text-slate-500" /><h2 className="font-semibold text-slate-950">Internal profitability</h2></div><div className="mt-4 space-y-2 text-sm">{calculation.lines.map((line) => <div key={line.lineId} className="flex items-start justify-between gap-4 border-b border-slate-100 pb-2"><div><div className="font-medium text-slate-900">{line.itemName}</div><div className="text-xs text-slate-500">{line.quantity} {line.unitCode} · waste {(line.wasteBasisPoints / 100).toFixed(0)}%</div></div><div className="text-right"><div className="font-semibold">{formatCents(line.lineSellCentsExGst)}</div><div className="text-xs text-slate-500">cost {formatCents(line.lineCostCentsExGst)}</div></div></div>)}<div className="pt-2"><div className="flex justify-between"><span>Total cost ex GST</span><strong>{formatCents(calculation.totalCostCentsExGst)}</strong></div><div className="mt-2 flex justify-between"><span>Sell ex GST</span><strong>{formatCents(calculation.subtotalCentsExGst)}</strong></div><div className="mt-2 flex justify-between"><span>GST</span><strong>{formatCents(calculation.gstCents)}</strong></div><div className="mt-2 flex justify-between text-base"><span>Customer total</span><strong>{formatCents(calculation.totalCentsIncGst)}</strong></div><div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3"><div><div className="text-xs text-slate-500">Gross profit ex GST</div><div className="mt-1 font-bold">{formatCents(calculation.grossProfitCentsExGst)}</div></div><div><div className="text-xs text-slate-500">Gross margin</div><div className="mt-1 font-bold">{formatBasisPoints(calculation.grossMarginBasisPoints)}</div></div></div>{settings ? <div className="mt-3 text-xs leading-5 text-slate-500">Default markup: {formatBasisPoints(settings.default_markup_basis_points)}. Markup and margin are different measures.</div> : null}</div></div></Card><Card className="space-y-4"><Field label="Customer quote message"><Textarea value={customerMessage} onChange={(event) => setCustomerMessage(event.target.value)} maxLength={12000} required /></Field><Field label="Assumptions" hint="One per line"><Textarea value={assumptions} onChange={(event) => setAssumptions(event.target.value)} /></Field><Field label="Exclusions" hint="One per line"><Textarea value={exclusions} onChange={(event) => setExclusions(event.target.value)} /></Field><div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs leading-5 text-emerald-800"><Check size={16} className="mt-0.5 shrink-0" /> Supabase independently rebuilds every price-book line, waste amount, markup, GST, deposit, profit and margin before saving.</div></Card><div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => { setCalculation(null); setStep(3); }}>Back</Button><Button className="flex-1" disabled={busy || !customerMessage.trim()} onClick={() => void saveQuote()}>{busy ? "Saving…" : "Create quote"}</Button></div></div> : null}
    </Page>
  );
}
