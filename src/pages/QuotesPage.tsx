import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers, listJobs, listQuotes } from "../lib/data";
import type { Customer, Job, QuoteSummary } from "../lib/types";

const filters = ["all", "draft", "sent", "accepted", "declined"] as const;

type Filter = (typeof filters)[number];

export function QuotesPage() {
  const { business } = useBusiness();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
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
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Quotes failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  const jobById = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const customerById = useMemo(() => new Map(customers.map((customer) => [customer.id, customer])), [customers]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return quotes.filter((quote) => {
      if (filter !== "all" && quote.status !== filter) return false;
      if (!needle) return true;
      const job = jobById.get(quote.job_id);
      const customer = job ? customerById.get(job.customer_id) : undefined;
      const haystack = `${quote.quote_number} ${quote.status} ${job?.label ?? ""} ${customer?.display_name ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [quotes, filter, search, jobById, customerById]);

  return (
    <Page>
      <PageHeader title="Quotes" description="Track drafts and completed quote stages." />
      {error ? <ErrorBanner message={error} /> : null}

      <div className="flex gap-2 overflow-x-auto pb-2">
        {filters.map((value) => (
          <button key={value} type="button" onClick={() => setFilter(value)} className={`shrink-0 rounded-full border px-3 py-2 text-xs font-extrabold capitalize ${filter === value ? "border-[#ff9200] bg-[#ff9200] text-[#0b1016]" : "border-slate-200 bg-white text-slate-500"}`}>
            {value}
          </button>
        ))}
      </div>

      <label className="mt-3 flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 shadow-sm">
        <Search size={18} className="text-slate-400" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search quotes…" className="min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-slate-400" />
      </label>

      {loading ? <LoadingBlock /> : (
        <div className="mt-4 overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
          {visible.length === 0 ? (
            <div className="p-4"><EmptyState title="No matching quotes" body="Change the filter or create a new quote." /></div>
          ) : visible.map((quote, index) => {
            const job = jobById.get(quote.job_id);
            const customer = job ? customerById.get(job.customer_id) : undefined;
            return (
              <Link key={quote.id} to={`/quotes/${quote.id}`} className={`block px-4 py-4 transition hover:bg-slate-50 ${index ? "border-t border-slate-100" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-[#0b1016]">{customer?.display_name ?? "Customer"} — {job?.label ?? "Quote"}</div>
                    <div className="mt-1 text-xs font-medium text-slate-500">Q-{String(quote.quote_number).padStart(4, "0")} · version {quote.current_version_number}</div>
                  </div>
                  <Status value={quote.status} />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Page>
  );
}
