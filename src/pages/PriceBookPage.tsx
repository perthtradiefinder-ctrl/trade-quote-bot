import { Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, EmptyState, ErrorBanner, LoadingBlock, Page, PageHeader } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { formatCents, listPriceBookItems } from "../lib/data";
import type { PriceBookItem } from "../lib/types";

export function PriceBookPage() {
  const { business } = useBusiness();
  const canManage = business?.role === "owner" || business?.role === "admin";
  const [items, setItems] = useState<PriceBookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void listPriceBookItems(business.businessId)
      .then(setItems)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Price book failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  const groups = useMemo(() => {
    const map = new Map<string, PriceBookItem[]>();
    for (const item of items) map.set(item.item_type, [...(map.get(item.item_type) ?? []), item]);
    return [...map.entries()];
  }, [items]);

  return (
    <Page>
      <PageHeader
        title="Price Book"
        description={canManage ? "Private approved pricing for the active business. Every edit creates a new historical version." : "Private approved pricing for the active business. Owner or admin access is required to change rates."}
        action={canManage ? <Link to="/price-book/new" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white"><Plus size={17} /> Add</Link> : undefined}
      />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : items.length === 0 ? (
        <div className="space-y-3">
          <EmptyState title="Price book is empty" body={canManage ? "Add approved materials, labour, equipment and disposal rates before producing customer quotes." : "Ask a business owner or admin to add approved pricing before producing customer quotes."} />
          {canManage ? <Link to="/price-book/new" className="block rounded-xl bg-slate-950 px-4 py-3 text-center text-sm font-semibold text-white">Add first price-book item</Link> : null}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([type, group]) => (
            <section key={type}>
              <h2 className="mb-2 text-sm font-semibold capitalize text-slate-700">{type}</h2>
              <div className="space-y-2">
                {group.map((item) => (
                  <Card key={item.id} className="p-0">
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-slate-950">{item.item_name}</div>
                          <div className="mt-1 text-xs text-slate-500">{item.item_code} · {item.unit_code} · version {item.current_version}</div>
                          <div className="mt-1 text-xs text-slate-400">{item.supplier_name ?? "Manual rate"}</div>
                        </div>
                        {canManage ? <Link aria-label={`Edit ${item.item_name}`} to={`/price-book/${item.id}/edit`} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil size={16} /></Link> : null}
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                        <div><div className="text-slate-400">Cost ex GST</div><div className="mt-1 font-semibold text-slate-800">{formatCents(item.unit_cost_cents_ex_gst)}</div></div>
                        <div><div className="text-slate-400">Pricing</div><div className="mt-1 font-semibold text-slate-800">{item.unit_sell_cents_ex_gst === null ? "Cost + markup" : formatCents(item.unit_sell_cents_ex_gst)}</div></div>
                        <div><div className="text-slate-400">Waste</div><div className="mt-1 font-semibold text-slate-800">{item.default_waste_basis_points / 100}%</div></div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </Page>
  );
}
