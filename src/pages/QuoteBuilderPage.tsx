import { Check, LockKeyhole } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Card, ErrorBanner, Field, LoadingBlock, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { DEFAULT_QUOTE_PRESENTATION, readQuoteBuilderDraft, writeQuoteBuilderDraft } from "../features/quotes/presentation";
import { listApprovedJobMakeovers, listJobs } from "../lib/data";
import type { Job, JobMakeover, QuotePresentation } from "../lib/types";

const DISPLAY_OPTIONS: Array<[keyof QuotePresentation, string, string]> = [
  ["includeHeroImage", "Approved proposed-result image", "Shows only an explicitly approved Paver Makeover."],
  ["includeBeforePhoto", "Before photo", "Shows the original site photo paired with an approved makeover."],
  ["includeProjectDetails", "Project details", "Customer and job details."],
  ["includeSelectedProducts", "Selected products", "Confirmed product, colours, pattern and border specification."],
  ["includeScope", "Scope of works", "Customer-facing scope wording."],
  ["includeInclusions", "Quoted works", "Customer-safe grouped work included in the immutable total."],
  ["includeExclusions", "Exclusions / assumptions", "Customer-facing assumptions and exclusions."],
  ["includeQuoteSummary", "Quote summary", "Immutable customer total. The total itself cannot be hidden or edited."],
  ["includeTerms", "Terms", "Validity and payment terms."],
  ["includeCustomNotes", "Custom note", "Optional customer-facing note; never used for pricing."],
];

export function QuoteBuilderPage() {
  const { business } = useBusiness();
  const [searchParams] = useSearchParams();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState(searchParams.get("job") ?? "");
  const [makeovers, setMakeovers] = useState<JobMakeover[]>([]);
  const [makeoverId, setMakeoverId] = useState<string | null>(null);
  const [presentation, setPresentation] = useState<QuotePresentation>({ ...DEFAULT_QUOTE_PRESENTATION });
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    void listJobs(business.businessId)
      .then((next) => setJobs(next.filter((job) => !["completed", "cancelled"].includes(job.status))))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Jobs failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  useEffect(() => {
    if (!business || !jobId) {
      setMakeovers([]);
      setMakeoverId(null);
      setPresentation({ ...DEFAULT_QUOTE_PRESENTATION });
      return;
    }
    const draft = readQuoteBuilderDraft(jobId);
    setPresentation(draft.presentation);
    setMakeoverId(draft.makeoverId);
    setSaved(false);
    void listApprovedJobMakeovers(business.businessId, jobId)
      .then((next) => {
        setMakeovers(next);
        if (draft.makeoverId && !next.some((item) => item.id === draft.makeoverId)) setMakeoverId(null);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Approved makeovers failed to load"));
  }, [business?.businessId, jobId]);

  function toggle(key: keyof QuotePresentation, checked: boolean) {
    setPresentation((current) => ({ ...current, [key]: checked }));
    setSaved(false);
  }

  function save() {
    if (!jobId) return;
    const next = writeQuoteBuilderDraft(jobId, { presentation, makeoverId });
    setPresentation(next.presentation);
    setMakeoverId(next.makeoverId);
    setSaved(true);
  }

  if (loading) return <Page><LoadingBlock label="Loading Quote Builder…" /></Page>;

  return (
    <Page>
      <PageHeader title="Quote Builder" description="Control customer presentation before the immutable quote version is created." />
      {error ? <ErrorBanner message={error} /> : null}
      <div className="space-y-4">
        <Card className="space-y-4">
          <Field label="Job">
            <Select value={jobId} onChange={(event) => setJobId(event.target.value)}>
              <option value="">Select job</option>
              {jobs.map((job) => <option key={job.id} value={job.id}>{job.label}</option>)}
            </Select>
          </Field>
          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-700">
            <LockKeyhole size={17} className="mt-0.5 shrink-0" />
            <span><strong>Commercial facts are protected.</strong> Quantities, approved rates, purchasing rules, waste, GST, markup, margin, deposits and totals cannot be edited here. Change an authoritative quote input and MakQuote recalculates them deterministically.</span>
          </div>
        </Card>

        {jobId ? <>
          <Card className="space-y-3">
            <h2 className="font-bold text-slate-950">Customer sections</h2>
            {DISPLAY_OPTIONS.map(([key, label, description]) => (
              <label key={key} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                <input className="mt-1 h-4 w-4" type="checkbox" checked={Boolean(presentation[key])} onChange={(event) => toggle(key, event.target.checked)} />
                <span><strong className="block text-slate-950">{label}</strong><span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span></span>
              </label>
            ))}
            {presentation.includeCustomNotes ? <Field label="Customer note" hint="Presentation only. It cannot alter quote calculations."><Textarea maxLength={2000} value={presentation.customNotes ?? ""} onChange={(event) => { setPresentation((current) => ({ ...current, customNotes: event.target.value })); setSaved(false); }} /></Field> : null}
          </Card>

          <Card className="space-y-3">
            <h2 className="font-bold text-slate-950">Approved Paver Makeover</h2>
            <Field label="Concept included with this quote">
              <Select value={makeoverId ?? ""} onChange={(event) => { setMakeoverId(event.target.value || null); setSaved(false); }}>
                <option value="">No approved concept</option>
                {makeovers.map((item, index) => <option key={item.id} value={item.id}>Approved concept {index + 1} · {new Date(item.approved_at).toLocaleString("en-AU")}</option>)}
              </Select>
            </Field>
            {makeovers.length === 0 ? <p className="text-xs leading-5 text-slate-500">No approved concept exists for this job. Create one in Paver Makeover if the customer quote should include a visual.</p> : null}
            <Link to={`/makeover?job=${encodeURIComponent(jobId)}`} className="inline-block text-sm font-semibold text-slate-700 underline">Open Paver Makeover</Link>
          </Card>

          <Card className="space-y-3">
            <h2 className="font-bold text-slate-950">Financial display</h2>
            <label className="flex items-start gap-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={presentation.showSubtotalExGst} onChange={(event) => toggle("showSubtotalExGst", event.target.checked)} /><span>Show subtotal ex GST</span></label>
            <label className="flex items-start gap-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={presentation.showGst} onChange={(event) => toggle("showGst", event.target.checked)} /><span>Show GST</span></label>
            <label className="flex items-start gap-3 text-sm"><input className="mt-1 h-4 w-4" type="checkbox" checked={presentation.showDepositAndBalance} onChange={(event) => toggle("showDepositAndBalance", event.target.checked)} /><span>Show deposit and balance when applicable</span></label>
            <p className="text-xs leading-5 text-slate-500">The immutable customer total is always shown and cannot be changed or hidden by Quote Builder.</p>
          </Card>

          <Button type="button" className="w-full" onClick={save}><Check size={17} className="mr-2 inline" /> Save customer presentation</Button>
          {saved ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">Quote Builder settings saved for this job. They will be snapshotted with the next immutable quote version.</div> : null}
          <Link to={`/quotes/new?job=${encodeURIComponent(jobId)}`} className="block rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-sm font-bold text-slate-900">Continue to quote</Link>
        </> : null}
      </div>
    </Page>
  );
}
