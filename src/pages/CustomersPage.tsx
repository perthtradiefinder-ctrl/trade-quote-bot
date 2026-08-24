import { ChevronRight, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorBanner, Input, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers } from "../lib/data";
import type { Customer } from "../lib/types";

export function CustomersPage() {
  const { business } = useBusiness();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void listCustomers(business.businessId)
      .then(setCustomers)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Customers failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return customers;
    return customers.filter((customer) => [customer.display_name, customer.email, customer.phone].some((value) => value?.toLowerCase().includes(term)));
  }, [customers, query]);

  return (
    <Page>
      <PageHeader
        title="Customers"
        description="Customer records are isolated to the active business."
        action={<Link to="/customers/new" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white"><Plus size={17} /> Add</Link>}
      />
      {error ? <ErrorBanner message={error} /> : null}
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-3 top-3.5 text-slate-400" size={17} />
        <Input aria-label="Search customers" placeholder="Search customers" value={query} onChange={(event) => setQuery(event.target.value)} style={{ paddingLeft: 38 }} />
      </div>

      {loading ? <LoadingBlock /> : filtered.length === 0 ? (
        <EmptyState title={customers.length === 0 ? "No customers yet" : "No matching customers"} body={customers.length === 0 ? "Add a customer before creating their first job and quote." : "Try a different name, email or phone number."} />
      ) : (
        <div className="space-y-2">
          {filtered.map((customer) => (
            <Link key={customer.id} to={`/customers/${customer.id}`} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-300">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-bold text-slate-700">{customer.display_name.slice(0, 2).toUpperCase()}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-slate-950">{customer.display_name}</span><Status value={customer.status} /></div>
                <div className="mt-1 truncate text-xs text-slate-500">{customer.phone ?? customer.email ?? "No contact details"}</div>
              </div>
              <ChevronRight size={18} className="text-slate-400" />
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}
