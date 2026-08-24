import { useEffect, useMemo, useState } from "react";
import { Card, EmptyState, ErrorBanner, LoadingBlock, Page, PageHeader } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { formatCents, listPriceBookItems } from "../lib/data";
import type { PriceBookItem } from "../lib/types";

export function PriceBookPage() {
  const { business } = useBusiness();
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
      <PageHeader title="Price Book" description="Private approved pricing for the active business." />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : items.length === 0 ? (
        <EmptyState title="Price book is empty" body="Add approved materials, labour, equipment and disposal rates before producing customer quotes." />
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
                          <div className="mt-1 text-xs text-slate-500">{item.item_code} · {item.unit_code} · v{item.current_version}</div>
                        </div>
                        <div className="text-right text-xs text-slate-500">{item.supplier_name ?? "Manual"}</div>
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                        <div><div className="text-slate-400">Cost</div><div className="mt-1 font-semibold text-slate-800">{formatCents(item.unit_cost_cents_ex_gst)}</div></div>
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
