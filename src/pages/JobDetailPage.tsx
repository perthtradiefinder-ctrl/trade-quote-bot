import { FilePlus2, MapPin, Pencil } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card, EmptyState, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers, listJobs, listQuotes } from "../lib/data";
import type { Customer, Job, QuoteSummary } from "../lib/types";

export function JobDetailPage() {
  const { jobId = "" } = useParams();
  const { business } = useBusiness();
  const [job, setJob] = useState<Job | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business || !jobId) return;
    setLoading(true);
    setError(null);
    void Promise.all([listJobs(business.businessId), listCustomers(business.businessId), listQuotes(business.businessId)])
      .then(([jobs, customers, allQuotes]) => {
        const nextJob = jobs.find((item) => item.id === jobId) ?? null;
        setJob(nextJob);
        setCustomer(nextJob ? customers.find((item) => item.id === nextJob.customer_id) ?? null : null);
        setQuotes(allQuotes.filter((quote) => quote.job_id === jobId));
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Job failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId, jobId]);

  const address = useMemo(() => job ? [job.address_line_1, job.suburb, job.state, job.postcode].filter(Boolean).join(", ") : "", [job]);

  if (loading) return <Page><LoadingBlock /></Page>;
  if (error) return <Page><ErrorBanner message={error} /></Page>;
  if (!job) return <Page><EmptyState title="Job not found" body="The job is unavailable to this business." /></Page>;

  return (
    <Page>
      <PageHeader
        title={job.label}
        description={customer?.display_name ?? "Customer"}
        action={<Link to={`/jobs/${job.id}/edit`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"><Pencil size={16} /> Edit</Link>}
      />
      <Card>
        <div className="flex items-start gap-3"><MapPin size={18} className="mt-0.5 shrink-0 text-slate-400" /><div><div className="text-sm font-medium text-slate-900">{address || "No site address"}</div>{job.site_notes ? <p className="mt-2 text-sm leading-6 text-slate-500">{job.site_notes}</p> : null}</div></div>
      </Card>
      <div className="mt-6 mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-950">Quotes</h2>
        <Link to={`/quotes/new?job=${job.id}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-3 text-sm font-semibold text-white"><FilePlus2 size={16} /> New quote</Link>
      </div>
      {quotes.length === 0 ? <EmptyState title="No quotes yet" body="Start a paving quote from this job." /> : (
        <div className="space-y-2">{quotes.map((quote) => <Link key={quote.id} to={`/quotes/${quote.id}`} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div><div className="text-sm font-semibold text-slate-950">Q-{String(quote.quote_number).padStart(4, "0")}</div><div className="mt-1 text-xs text-slate-500">Version {quote.current_version_number}</div></div><Status value={quote.status} /></Link>)}</div>
      )}
    </Page>
  );
}
