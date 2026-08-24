import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listJobs, upsertJob } from "../lib/data";

const STATES = ["WA", "NSW", "VIC", "QLD", "SA", "TAS", "ACT", "NT"];

export function JobFormPage() {
  const { customerId, jobId } = useParams();
  const navigate = useNavigate();
  const { business } = useBusiness();
  const [resolvedCustomerId, setResolvedCustomerId] = useState(customerId ?? "");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [suburb, setSuburb] = useState("");
  const [state, setState] = useState("WA");
  const [postcode, setPostcode] = useState("");
  const [siteNotes, setSiteNotes] = useState("");
  const [loading, setLoading] = useState(Boolean(jobId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business || !jobId) return;
    setLoading(true);
    void listJobs(business.businessId).then((jobs) => {
      const job = jobs.find((item) => item.id === jobId);
      if (!job) throw new Error("Job not found");
      setResolvedCustomerId(job.customer_id);
      setLabel(job.label);
      setDescription(job.description ?? "");
      setAddressLine1(job.address_line_1 ?? "");
      setSuburb(job.suburb ?? "");
      setState(job.state ?? "WA");
      setPostcode(job.postcode ?? "");
      setSiteNotes(job.site_notes ?? "");
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Job failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId, jobId]);

  const anyAddress = Boolean(addressLine1 || suburb || postcode);
  const addressComplete = !anyAddress || Boolean(addressLine1.trim() && suburb.trim() && state && /^\d{4}$/.test(postcode));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!business || !resolvedCustomerId) return;
    if (!addressComplete) {
      setError("Enter all four address fields, or leave all address fields blank.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await upsertJob(business.businessId, {
        id: jobId,
        customerId: resolvedCustomerId,
        label: label.trim(),
        description: description.trim() || undefined,
        status: "quoting",
        addressLine1: addressLine1.trim() || undefined,
        suburb: suburb.trim() || undefined,
        state: anyAddress ? state : undefined,
        postcode: postcode.trim() || undefined,
        siteNotes: siteNotes.trim() || undefined,
      });
      navigate(`/jobs/${result.jobId}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Job could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      <PageHeader title={jobId ? "Edit job" : "New job"} description="Site details used by the quote workflow." />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : (
        <form onSubmit={submit} className="space-y-4">
          <Card className="space-y-4">
            <Field label="Job name"><Input value={label} onChange={(event) => setLabel(event.target.value)} minLength={2} maxLength={160} required placeholder="e.g. Smith driveway" /></Field>
            <Field label="Description"><Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} placeholder="Optional scope note" /></Field>
          </Card>
          <Card className="space-y-4">
            <h2 className="font-semibold text-slate-950">Site address</h2>
            <Field label="Street address"><Input value={addressLine1} onChange={(event) => setAddressLine1(event.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Suburb"><Input value={suburb} onChange={(event) => setSuburb(event.target.value)} /></Field>
              <Field label="Postcode"><Input inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={postcode} onChange={(event) => setPostcode(event.target.value.replace(/\D/g, "").slice(0, 4))} /></Field>
            </div>
            <Field label="State"><Select value={state} onChange={(event) => setState(event.target.value)}>{STATES.map((value) => <option key={value}>{value}</option>)}</Select></Field>
            <Field label="Site notes" hint="Access, existing surface, drainage or other observations."><Textarea value={siteNotes} onChange={(event) => setSiteNotes(event.target.value)} maxLength={4000} /></Field>
          </Card>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={saving || label.trim().length < 2 || !addressComplete}>{saving ? "Saving…" : "Save job"}</Button>
          </div>
        </form>
      )}
    </Page>
  );
}
