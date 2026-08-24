import { ArrowRight, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, EmptyState, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers, listJobs, listQuotes } from "../lib/data";
import type { Customer, Job, QuoteSummary } from "../lib/types";

export function DashboardPage() {
  const { business } = useBusiness();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void Promise.all([
      listCustomers(business.businessId),
      listJobs(business.businessId),
      listQuotes(business.businessId),
    ]).then(([nextCustomers, nextJobs, nextQuotes]) => {
      setCustomers(nextCustomers);
      setJobs(nextJobs);
      setQuotes(nextQuotes);
    }).catch((cause) => {
      setError(cause instanceof Error ? cause.message : "Dashboard failed to load");
    }).finally(() => setLoading(false));
  }, [business?.businessId]);

  const jobById = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const customerById = useMemo(() => new Map(customers.map((customer) => [customer.id, customer])), [customers]);
  const counts = useMemo(() => ({
    draft: quotes.filter((quote) => quote.status === "draft").length,
    sent: quotes.filter((quote) => quote.status === "sent").length,
    accepted: quotes.filter((quote) => quote.status === "accepted").length,
  }), [quotes]);

  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description={business?.displayName}
        action={
          <Link to="/quotes/new" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">
            <Plus size={17} /> New Quote
          </Link>
        }
      />

      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : (
        <>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              ["Draft", counts.draft],
              ["Sent", counts.sent],
              ["Accepted", counts.accepted],
            ].map(([label, value]) => (
              <Card key={String(label)} className="p-3 sm:p-4">
                <div className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">{value}</div>
                <div className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">{label}</div>
              </Card>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-950">Recent quotes</h2>
            <span className="text-xs text-slate-500">{quotes.length} total</span>
          </div>

          <div className="mt-3 space-y-2">
            {quotes.length === 0 ? (
              <EmptyState title="No quotes yet" body="Create the first quote from site measurements and your approved price book." />
            ) : quotes.slice(0, 8).map((quote) => {
              const job = jobById.get(quote.job_id);
              const customer = job ? customerById.get(job.customer_id) : undefined;
              return (
                <Link key={quote.id} to={`/quotes/${quote.id}`} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">Q-{String(quote.quote_number).padStart(4, "0")}</span>
                      <Status value={quote.status} />
                    </div>
                    <div className="mt-1 truncate text-sm text-slate-700">{job?.label ?? "Quote"}</div>
                    <div className="truncate text-xs text-slate-500">{customer?.display_name ?? "Customer"} · v{quote.current_version_number}</div>
                  </div>
                  <ArrowRight size={18} className="shrink-0 text-slate-400" />
                </Link>
              );
            })}
          </div>
        </>
      )}
    </Page>
  );
}
