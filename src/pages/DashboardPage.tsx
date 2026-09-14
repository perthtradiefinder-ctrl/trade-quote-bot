import { ArrowRight, Image, LayoutTemplate, Plus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorBanner, LoadingBlock, QuickQuoteMark, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers, listJobs, listQuotes } from "../lib/data";
import type { Customer, Job, QuoteSummary } from "../lib/types";

const dashboardBackground = {
  backgroundColor: "#111418",
  backgroundImage: [
    "radial-gradient(circle at 20% 18%, rgba(255,100,0,0.16), transparent 24%)",
    "radial-gradient(circle at 74% 34%, rgba(255,255,255,0.035), transparent 30%)",
    "linear-gradient(135deg, rgba(255,255,255,0.025) 0%, rgba(255,255,255,0) 30%, rgba(0,0,0,0.22) 70%)",
    "repeating-linear-gradient(118deg, rgba(255,255,255,0.018) 0px, rgba(255,255,255,0.018) 1px, transparent 1px, transparent 14px)",
  ].join(","),
};

const makquoteHeroTexture = {
  backgroundColor: "#12161C",
  backgroundImage: [
    "radial-gradient(circle at 15% 18%, rgba(255,100,0,0.18), transparent 28%)",
    "linear-gradient(116deg, transparent 0 72%, rgba(255,100,0,0.58) 72.2%, rgba(255,100,0,0.12) 73%, transparent 75%)",
    "linear-gradient(145deg, rgba(255,255,255,0.07), rgba(255,255,255,0.018) 42%, rgba(0,0,0,0.38))",
    "repeating-linear-gradient(122deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 1px, transparent 1px, transparent 15px)",
  ].join(","),
};

export function DashboardPage() {
  const { business } = useBusiness();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true); setError(null);
    void Promise.all([listCustomers(business.businessId), listJobs(business.businessId), listQuotes(business.businessId)])
      .then(([nextCustomers, nextJobs, nextQuotes]) => { setCustomers(nextCustomers); setJobs(nextJobs); setQuotes(nextQuotes); })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Dashboard failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  const jobById = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const customerById = useMemo(() => new Map(customers.map((customer) => [customer.id, customer])), [customers]);
  const accepted = useMemo(() => quotes.filter((quote) => quote.status === "accepted").length, [quotes]);
  const activeJobs = useMemo(() => jobs.filter((job) => !["completed", "cancelled"].includes(job.status)).length, [jobs]);

  return (
    <main className="relative min-h-screen overflow-hidden pb-28 text-white lg:pb-10" style={dashboardBackground}>
      <div className="pointer-events-none absolute right-[-16%] top-0 h-[300px] w-[62%] rotate-[35deg] border-l border-[#FF6400]/70 bg-gradient-to-r from-transparent via-[#FF6400]/5 to-[#FF6400]/15 shadow-[-2px_0_18px_rgba(255,100,0,0.35)]" />
      <div className="relative mx-auto w-full max-w-5xl px-4 pb-8 pt-4 sm:px-6 lg:px-8 lg:pt-6">
        <section
          aria-label="MakQuote Paving dashboard header"
          className="relative isolate -mx-4 mb-3 flex flex-col items-center overflow-hidden px-4 pb-5 pt-4 text-center shadow-[0_14px_34px_rgba(0,0,0,0.28)] sm:mx-0 sm:rounded-[18px] sm:border sm:border-white/10 sm:pb-6 sm:pt-5"
          style={makquoteHeroTexture}
        >
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),transparent_46%,rgba(0,0,0,0.24))]" />
          <div className="relative flex flex-col items-center drop-shadow-[0_12px_18px_rgba(0,0,0,0.52)]" aria-label="MakQuote logo">
            <QuickQuoteMark size={96} inverse />
            <h1 className="mt-2 text-[42px] font-black leading-none sm:text-[54px]">
              <span className="bg-gradient-to-b from-white via-[#D8D8D8] to-[#8A8A8A] bg-clip-text text-transparent">MAK</span>
              <span className="bg-gradient-to-b from-[#FF8A2A] via-[#FF6400] to-[#D94F00] bg-clip-text text-transparent">QUOTE</span>
            </h1>
          </div>
          <p className="relative mt-3 text-[10px] font-black text-slate-100 sm:text-xs">MEASURE. VISUALISE. COST. QUOTE.</p>
          <p className="relative mt-1 text-[12px] font-black text-[#FF6400] sm:text-sm">PAVING</p>
        </section>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Link to="/quotes/describe" className="flex min-h-28 flex-col items-center justify-center rounded-[22px] bg-[#FF6400] px-3 text-center text-white shadow-[0_14px_34px_rgba(255,100,0,0.28)] transition hover:bg-[#E85B00] sm:min-h-32"><Plus size={32} strokeWidth={2.35} /><span className="mt-2 text-[15px] font-black sm:text-base">New Quote</span><span className="mt-1 text-[11px] font-medium text-orange-100 sm:text-xs">Speak, type or add photos</span></Link>
          <Link to="/makeover" className="flex min-h-28 flex-col items-center justify-center rounded-[22px] bg-white px-3 text-center text-[#1F2328] shadow-[0_12px_30px_rgba(0,0,0,0.34)] sm:min-h-32"><Image size={30} strokeWidth={2.2} /><span className="mt-2 text-[15px] font-black sm:text-base">Makeover</span><span className="mt-1 text-[11px] font-medium text-slate-500 sm:text-xs">Upload &amp; visualise</span></Link>
          <Link to="/quote-builder" className="flex min-h-24 flex-col items-center justify-center rounded-[22px] bg-white px-3 text-center text-[#1F2328] shadow-[0_12px_30px_rgba(0,0,0,0.34)] sm:min-h-28"><LayoutTemplate size={25} strokeWidth={2.2} /><span className="mt-2 text-[15px] font-black sm:text-base">Quote Builder</span><span className="mt-1 text-[11px] font-medium text-slate-500 sm:text-xs">Customer presentation</span></Link>
          <Link to="/customers" className="flex min-h-24 flex-col items-center justify-center rounded-[22px] bg-white px-3 text-center text-[#1F2328] shadow-[0_12px_30px_rgba(0,0,0,0.34)] sm:min-h-28"><Users size={26} strokeWidth={2.2} /><span className="mt-2 text-[15px] font-black sm:text-base">Customers</span></Link>
        </div>

        {error ? <div className="mt-4"><ErrorBanner message={error} /></div> : null}
        {loading ? <LoadingBlock label="Loading dashboard…" /> : <>
          <section className="mt-5 overflow-hidden rounded-[22px] bg-white text-[#1F2328] shadow-[0_12px_30px_rgba(0,0,0,0.34)]"><div className="border-b border-slate-100 px-4 py-3 text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">This week</div><div className="grid grid-cols-3 divide-x divide-slate-200">{[[String(quotes.length), "Quotes"], [String(accepted), "Accepted"], [String(activeJobs), "Active jobs"]].map(([value, label]) => <div key={label} className="px-3 py-4 text-center"><div className="text-2xl font-black tracking-[-0.04em]">{value}</div><div className="mt-1 text-[10px] font-bold text-slate-500">{label}</div></div>)}</div></section>
          <div className="mt-6 flex items-end justify-between gap-3"><div><p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#FF6400]">Recent quotes</p><h2 className="mt-1 text-xl font-black tracking-[-0.03em]">Latest work</h2></div><Link to="/quotes" className="text-xs font-bold text-slate-400 hover:text-white">View all</Link></div>
          <div className="mt-3 overflow-hidden rounded-[22px] bg-white text-[#1F2328] shadow-[0_12px_30px_rgba(0,0,0,0.34)]">
            {quotes.length === 0 ? <div className="p-4"><EmptyState title="No quotes yet" body="Create your first quote from site measurements and your approved Price Book." /></div> : quotes.slice(0, 6).map((quote, index) => { const job = jobById.get(quote.job_id); const customer = job ? customerById.get(job.customer_id) : undefined; return <Link key={quote.id} to={`/quotes/${quote.id}`} className={`flex min-h-[76px] items-center gap-3 px-4 py-3 transition hover:bg-slate-50 ${index ? "border-t border-slate-100" : ""}`}><div className="min-w-0 flex-1"><div className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-black">{customer?.display_name ?? "Customer"} <span className="font-medium text-slate-400">—</span> {job?.label ?? "Quote"}</span></div><div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500"><span>Q-{String(quote.quote_number).padStart(4, "0")}</span><Status value={quote.status} /></div></div><ArrowRight size={18} className="shrink-0 text-slate-400" /></Link>; })}
          </div>
        </>}
      </div>
    </main>
  );
}
