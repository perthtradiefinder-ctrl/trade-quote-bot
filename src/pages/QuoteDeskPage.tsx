import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, ErrorBanner, Field, Input, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { buildQuoteDeskRecords, QUOTE_DESK_SERVICES, validateQuoteDeskIntake, type QuoteDeskIntake } from "../features/quote-desk/intake";
import { listPriceBookItems, upsertCustomer, upsertJob, uploadJobPhoto } from "../lib/data";

const empty: QuoteDeskIntake = {
  customerName: "", email: "", phone: "", jobLabel: "", serviceType: QUOTE_DESK_SERVICES[0],
  addressLine1: "", suburb: "", postcode: "", areaM2: "", areaConfirmed: false,
  description: "", siteNotes: "", customerPermission: false,
};

export function QuoteDeskPage() {
  const navigate = useNavigate();
  const { business } = useBusiness();
  const [form, setForm] = useState<QuoteDeskIntake>({ ...empty });
  const [photos, setPhotos] = useState<File[]>([]);
  const [priceCount, setPriceCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedJob, setSavedJob] = useState<string | null>(null);
  const canEdit = business?.role === "owner" || business?.role === "admin" || business?.role === "estimator";

  useEffect(() => {
    if (!business) return;
    let active = true;
    setPriceCount(null);
    void listPriceBookItems(business.businessId)
      .then((items) => { if (active) setPriceCount(items.filter((item) => item.is_active).length); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Unable to read price book"); });
    return () => { active = false; };
  }, [business?.businessId]);

  function set<K extends keyof QuoteDeskIntake>(name: K, value: QuoteDeskIntake[K]) {
    setForm((previous) => ({ ...previous, [name]: value }));
    setError(null);
  }

  function choosePhotos(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (selected.length > 3 || selected.some((file) =>
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size < 1 || file.size > 10 * 1024 * 1024
    )) {
      setPhotos([]);
      setError("Choose up to three JPEG, PNG or WebP photos, each under 10 MB.");
      return;
    }
    setPhotos(selected);
    setError(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!business || !canEdit || saving || savedJob) return;
    const errors = validateQuoteDeskIntake(form);
    if (errors.length) { setError(errors.join(" ")); return; }
    const records = buildQuoteDeskRecords(form);
    setSaving(true);
    setError(null);
    let createdJobId: string | null = null;
    try {
      // Existing tenant-scoped RPCs are the only write boundary. No price or
      // customer-facing quote is created or automatically sent by this page.
      const customer = await upsertCustomer(business.businessId, records.customer);
      const job = await upsertJob(business.businessId, { customerId: customer.customerId, ...records.job });
      createdJobId = job.jobId;
      setSavedJob(createdJobId);

      for (const photo of photos) {
        await uploadJobPhoto({
          businessId: business.businessId,
          jobId: createdJobId,
          blob: photo,
          originalFilename: photo.name,
        });
      }

      if (records.quoteBuilderArea) {
        // Uses the existing signed-in estimator's intake handoff; the quote
        // builder requires a fresh explicit measurement confirmation.
        sessionStorage.setItem("quickquote:intake:" + createdJobId, JSON.stringify({
          serviceType: form.serviceType,
          areaM2: records.quoteBuilderArea,
          description: form.description,
          notes: form.siteNotes,
        }));
        navigate("/quotes/new?job=" + encodeURIComponent(createdJobId) + "&intake=1");
      } else {
        navigate("/jobs/" + encodeURIComponent(createdJobId));
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "Unknown error";
      setError(createdJobId
        ? "Job saved but photo upload or next step failed: " + reason + ". Open the saved job; do not resubmit."
        : "Intake incomplete: " + reason + ". Check Customers for a partial record before retrying.");
    } finally { setSaving(false); }
  }

  return (
    <Page>
      <PageHeader title="Quote Desk · Pilot" description="Create an assisted paving job under the active contractor business. Nothing is quoted, approved or sent automatically." />
      <Card className="mb-4 space-y-2">
        <h2 className="font-extrabold text-slate-950">Current contractor account</h2>
        <p className="text-sm text-slate-600">{business?.displayName ?? "Not selected"} — contractor-private information remains in this business account. Cross-business access is not supported here.</p>
        <p className="text-sm text-slate-700">{priceCount === null ? "Loading approved price book…" : String(priceCount) + " active price-book items."} <Link to="/price-book" className="font-bold text-orange-600 underline">Review rates</Link></p>
      </Card>
      <Card className="mb-4 space-y-2">
        <h2 className="font-extrabold text-slate-950">Required service checks</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-700">
          <li>Confirm customer permission and project details.</li>
          <li>Verify dimensions, site conditions, inclusions and exclusions.</li>
          <li>Calculate with this contractor's approved price book.</li>
          <li>Obtain contractor approval of the exact saved scope, price and terms.</li>
          <li>Only then deliver their quote and record the outcome.</li>
        </ol>
        <p className="text-xs font-semibold text-amber-800">Contractor approval and delivery are still manual pilot controls; customer quote acceptance is not contractor sign-off.</p>
      </Card>
      {!canEdit ? <ErrorBanner message="Your role does not permit assisted intake. Contact the business owner or admin." /> : null}
      {error ? <ErrorBanner message={error} /> : null}
      {savedJob ? (
        <Card className="space-y-3">
          <h2 className="font-extrabold text-emerald-800">Job record created</h2>
          <p className="text-sm">Do not submit again. Your existing job is available below.</p>
          <Link className="font-bold text-orange-600 underline" to={"/jobs/" + savedJob}>Open saved job</Link>
        </Card>
      ) : (
        <form className="space-y-4" onSubmit={(event) => void save(event)}>
          <Card className="space-y-3">
            <h2 className="text-lg font-extrabold">1. Homeowner</h2>
            <Field label="Customer name"><Input required maxLength={160} value={form.customerName} onChange={(e) => set("customerName", e.target.value)} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Email"><Input type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
              <Field label="Phone"><Input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
            </div>
            <p className="text-xs text-slate-500">Provide at least one contact method.</p>
          </Card>
          <Card className="space-y-3">
            <h2 className="text-lg font-extrabold">2. Job scope</h2>
            <Field label="Job label"><Input required maxLength={160} value={form.jobLabel} placeholder="Carramar driveway" onChange={(e) => set("jobLabel", e.target.value)} /></Field>
            <Field label="Paving service"><Select value={form.serviceType} onChange={(e) => set("serviceType", e.target.value)}>{QUOTE_DESK_SERVICES.map((service) => <option value={service} key={service}>{service}</option>)}</Select></Field>
            <Field label="Street address"><Input required maxLength={200} value={form.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Suburb"><Input required maxLength={100} value={form.suburb} onChange={(e) => set("suburb", e.target.value)} /></Field>
              <Field label="Postcode"><Input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={form.postcode} onChange={(e) => set("postcode", e.target.value.replace(/\D/g, "").slice(0, 4))} /></Field>
            </div>
            <Field label="Measured area in m² (optional)" hint="Leave blank if a site measurement is still required."><Input inputMode="decimal" value={form.areaM2} placeholder="45" onChange={(e) => set("areaM2", e.target.value)} /></Field>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm leading-5">
              <input className="mt-1 h-4 w-4 shrink-0" type="checkbox" checked={form.areaConfirmed} onChange={(e) => set("areaConfirmed", e.target.checked)} />
              Measurements were supplied and confirmed by the submitter. The estimator must verify before quoting.
            </label>
            <Field label="Scope and material preferences"><Textarea maxLength={3000} value={form.description} placeholder="Pavers, removal, new base, edging…" onChange={(e) => set("description", e.target.value)} /></Field>
            <Field label="Site observations"><Textarea maxLength={3000} value={form.siteNotes} placeholder="Access, slope, drainage, spoil…" onChange={(e) => set("siteNotes", e.target.value)} /></Field>
            <Field label="Site photographs (optional)" hint="Up to three JPEG/PNG/WebP images, no more than 10 MB each."><input type="file" multiple accept="image/jpeg,image/png,image/webp" className="block w-full rounded-xl border border-slate-300 p-3 text-sm" onChange={(e) => choosePhotos(e.target.files)} /></Field>
          </Card>
          <Card className="space-y-3">
            <h2 className="text-lg font-extrabold">3. Privacy and confirmation</h2>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm leading-5">
              <input className="mt-1 h-4 w-4 shrink-0" type="checkbox" required checked={form.customerPermission} onChange={(e) => set("customerPermission", e.target.checked)} />
              I confirm the customer permits storing their contact details and project information to prepare and discuss a quote with this contractor.
            </label>
            <p className="text-xs leading-5 text-slate-600">This records an enquiry inside the selected business only. No quote, price or customer message is automatically issued.</p>
            <Button className="w-full" type="submit" disabled={saving || !canEdit || !business}>{saving ? "Saving…" : "Save and begin quote"}</Button>
          </Card>
        </form>
      )}
    </Page>
  );
}
