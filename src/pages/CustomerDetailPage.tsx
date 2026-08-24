import { BriefcaseBusiness, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { EmptyState, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers, listJobs } from "../lib/data";
import type { Customer, Job } from "../lib/types";

export function CustomerDetailPage() {
  const { customerId = "" } = useParams();
  const { business } = useBusiness();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business || !customerId) return;
    setLoading(true);
    setError(null);
    void Promise.all([listCustomers(business.businessId), listJobs(business.businessId)])
      .then(([customers, allJobs]) => {
        setCustomer(customers.find((item) => item.id === customerId) ?? null);
        setJobs(allJobs.filter((job) => job.customer_id === customerId));
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Customer failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId, customerId]);

  const address = useMemo(() => (job: Job) => [job.address_line_1, job.suburb, job.state, job.postcode].filter(Boolean).join(", "), []);

  if (loading) return <Page><LoadingBlock /></Page>;
  if (error) return <Page><ErrorBanner message={error} /></Page>;
  if (!customer) return <Page><EmptyState title="Customer not found" body="The customer is unavailable to this business." /></Page>;

  return (
    <Page>
      <PageHeader
        title={customer.display_name}
        description={[customer.phone, customer.email].filter(Boolean).join(" · ") || "No contact details"}
        action={<Link to={`/customers/${customer.id}/edit`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"><Pencil size={16} /> Edit</Link>}
      />
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-950">Jobs</h2>
        <Link to={`/customers/${customer.id}/jobs/new`} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-3 text-sm font-semibold text-white"><Plus size={16} /> New job</Link>
      </div>
      {jobs.length === 0 ? <EmptyState title="No jobs yet" body="Create a job to record the site address and quoting details." /> : (
        <div className="space-y-2">
          {jobs.map((job) => (
            <Link key={job.id} to={`/jobs/${job.id}`} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-300">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-700"><BriefcaseBusiness size={18} /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-slate-950">{job.label}</span><Status value={job.status} /></div>
                <div className="mt-1 truncate text-xs text-slate-500">{address(job) || "No site address"}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}
