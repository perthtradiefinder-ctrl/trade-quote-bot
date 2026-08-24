import { ArrowRight, Mic, PenLine, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorBanner, LoadingBlock, Status } from "../components/ui";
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
  const accepted = useMemo(() => quotes.filter((quote) => quote.status === "accepted").length, [quotes]);
  const activeJobs = useMemo(() => jobs.filter((job) => !["completed", "cancelled"].includes(job.status)).length, [jobs]);

  return (
    <main className="min-h-[calc(100vh-74px)] bg-[#0b1016] pb-28 text-white lg:pb-10">
      <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-5 sm:px-6 lg:px-8">
        <section className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-lg font-black tracking-[-0.03em]">G&apos;day</p>
            <p className="mt-1 truncate text-sm font-medium text-slate-400">{business?.displayName}</p>
          </div>
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#ff9200] text-sm font-black text-[#0b1016]" aria-hidden="true">
            {(business?.displayName ?? "Q").slice(0, 1).toUpperCase()}
          </div>
        </section>

        <Link to="/quotes/new" className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#ff9200] px-4 text-sm font-black text-[#0b1016] shadow-[0_10px_28px_rgba(255,146,0,0.26)] transition hover:bg-[#f58a00]">
          <Plus size={20} strokeWidth={2.5} /> CREATE QUOTE
        </Link>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Link to="/quotes/describe" className="flex min-h-28 flex-col items-center justify-center rounded-[18px] bg-white px-3 text-center text-[#0b1016] shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
            <Mic size={24} strokeWidth={2.2} />
            <span className="mt-2 text-sm font-black">Describe Job (AI)</span>
            <span className="mt-1 text-[11px] font-medium text-slate-500">Voice, text + photos</span>
          </Link>
          <Link to="/quotes/new" className="flex min-h-28 flex-col items-center justify-center rounded-[18px] bg-white px-3 text-center text-[#0b1016] shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
            <PenLine size={24} strokeWidth={2.2} />
            <span className="mt-2 text-sm font-black">Build Manually</span>
            <span className="mt-1 text-[11px] font-medium text-slate-500">Step by step</span>
          </Link>
        </div>

        {error ? <div className="mt-4"><ErrorBanner message={error} /></div> : null}
        {loading ? <LoadingBlock label="Loading dashboard…" /> : (
          <>
            <section className="mt-5 overflow-hidden rounded-[18px] bg-white text-[#0b1016] shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
              <div className="border-b border-slate-100 px-4 py-3 text-[11px] font-black uppercase tracking-[0.12em] text-slate-500">This week</div>
              <div className="grid grid-cols-3 divide-x divide-slate-200">
                {[
                  [String(quotes.length), "Quotes"],
                  [String(accepted), "Accepted"],
                  [String(activeJobs), "Active jobs"],
                ].map(([value, label]) => (
                  <div key={label} className="px-3 py-4 text-center">
                    <div className="text-2xl font-black tracking-[-0.04em]">{value}</div>
                    <div className="mt-1 text-[10px] font-bold text-slate-500">{label}</div>
                  </div>
                ))}
              </div>
            </section>

            <div className="mt-6 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#ff9200]">Recent quotes</p>
                <h2 className="mt-1 text-xl font-black tracking-[-0.03em]">Latest work</h2>
              </div>
              <Link to="/quotes" className="text-xs font-bold text-slate-400 hover:text-white">View all</Link>
            </div>

            <div className="mt-3 overflow-hidden rounded-[18px] bg-white text-[#0b1016] shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
              {quotes.length === 0 ? (
                <div className="p-4"><EmptyState title="No quotes yet" body="Create your first quote from site measurements and your approved price book." /></div>
              ) : quotes.slice(0, 6).map((quote, index) => {
                const job = jobById.get(quote.job_id);
                const customer = job ? customerById.get(job.customer_id) : undefined;
                return (
                  <Link key={quote.id} to={`/quotes/${quote.id}`} className={`flex min-h-[76px] items-center gap-3 px-4 py-3 transition hover:bg-slate-50 ${index ? "border-t border-slate-100" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-black">{customer?.display_name ?? "Customer"} <span className="font-medium text-slate-400">—</span> {job?.label ?? "Quote"}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <span>Q-{String(quote.quote_number).padStart(4, "0")}</span>
                        <Status value={quote.status} />
                      </div>
                    </div>
                    <ArrowRight size={18} className="shrink-0 text-slate-400" />
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
