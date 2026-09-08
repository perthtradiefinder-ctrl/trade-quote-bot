import { FileDown, ImageDown, LockKeyhole, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Card, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { groupCustomerPricingLines } from "../features/quotes/customer-scope";
import { downloadCustomerQuoteJpeg, downloadCustomerQuotePdf, shareCustomerQuoteFiles } from "../features/quotes/customer-quote-export";
import { formatBasisPoints, formatCents } from "../lib/data";
import { loadQuoteDetail, type QuoteDetail } from "../lib/quote-detail";

export function QuoteDetailPage() {
  const { quoteId } = useParams();
  const { business } = useBusiness();
  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [mode, setMode] = useState<"internal" | "customer">("internal");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business || !quoteId) return;
    setLoading(true);
    setError(null);
    void loadQuoteDetail(business.businessId, quoteId)
      .then(setDetail)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Quote failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId, quoteId]);

  if (loading) return <Page><LoadingBlock label="Loading quote…" /></Page>;
  if (error || !detail) return <Page>{error ? <ErrorBanner message={error} /> : null}</Page>;
  if (!business) return <Page><ErrorBanner message="Business context is unavailable" /></Page>;

  return (
    <Page>
      <PageHeader
        title={`Q-${String(detail.quote.quote_number).padStart(4, "0")}`}
        description={`${detail.customer.display_name} · ${detail.job.label} · version ${detail.version.version_number}`}
        action={<Status value={detail.quote.status} />}
      />

      {detail.quote.status === "accepted" ? (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <LockKeyhole size={18} className="mt-0.5 shrink-0" />
          <div><strong className="block">Accepted version locked</strong><span className="mt-1 block text-xs leading-5 text-emerald-800">QuickQuote will not silently modify or replace this accepted customer quote.</span></div>
        </div>
      ) : null}

      <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-200 p-1">
        <button className={`min-h-10 rounded-lg text-sm font-semibold ${mode === "internal" ? "bg-white shadow-sm" : "text-slate-600"}`} onClick={() => setMode("internal")}>Internal</button>
        <button className={`min-h-10 rounded-lg text-sm font-semibold ${mode === "customer" ? "bg-white shadow-sm" : "text-slate-600"}`} onClick={() => setMode("customer")}>Customer preview</button>
      </div>

      {mode === "internal" ? (
        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold">Profitability</h2>
            <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <Metric label="Cost ex GST" value={formatCents(detail.pricing.total_cost_cents_ex_gst)} />
              <Metric label="Sell ex GST" value={formatCents(detail.pricing.subtotal_cents_ex_gst)} />
              <Metric label="Gross profit" value={formatCents(detail.pricing.gross_profit_cents_ex_gst)} />
              <Metric label="Gross margin" value={formatBasisPoints(detail.pricing.gross_margin_basis_points)} />
              <Metric label="GST" value={formatCents(detail.pricing.gst_cents)} />
              <Metric label="Customer total" value={formatCents(detail.pricing.total_cents_inc_gst)} strong />
            </div>
          </Card>
          <Card>
            <h2 className="text-sm font-semibold">Pricing lines</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Internal only. These approved material, labour, equipment and disposal components are not exposed as individual customer quote lines.</p>
            <div className="mt-3 divide-y divide-slate-100">
              {detail.lines.map((line) => (
                <div key={line.line_number} className="flex items-center gap-3 py-3 text-sm">
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{line.item_name}</div><div className="text-xs text-slate-500">{line.quantity} {line.unit_code} · {line.item_type}</div></div>
                  <div className="font-semibold">{formatCents(line.line_total_cents_inc_gst)}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : (
        <CustomerPreview detail={detail} businessId={business.businessId} businessName={business.displayName} />
      )}
    </Page>
  );
}

function CustomerPreview({ detail, businessId, businessName }: { detail: QuoteDetail; businessId: string; businessName: string }) {
  const customerGroups = useMemo(() => groupCustomerPricingLines(detail.lines), [detail.lines]);
  const groupedTotal = customerGroups.reduce((sum, group) => sum + group.totalCentsIncGst, 0);
  const exportBlocked = groupedTotal !== detail.pricing.total_cents_inc_gst;
  const [exportBusy, setExportBusy] = useState<"pdf" | "jpeg" | "share" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const runExport = async (kind: "pdf" | "jpeg" | "share", task: () => Promise<void>) => {
    setExportBusy(kind);
    setExportError(null);
    setShareNote(null);
    try {
      await task();
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : "Quote export failed");
    } finally {
      setExportBusy(null);
    }
  };

  return (
    <div className="space-y-5 rounded-3xl bg-white p-5 shadow-sm sm:p-8">
      <div className="border-b border-slate-200 pb-5">
        <div className="text-xl font-bold tracking-tight">{businessName}</div>
        <div className="mt-1 text-sm text-slate-500">Quote Q-{String(detail.quote.quote_number).padStart(4, "0")}</div>
      </div>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div><div className="text-xs font-medium uppercase tracking-wide text-slate-400">Prepared for</div><div className="mt-1 font-semibold">{detail.customer.display_name}</div><div className="text-slate-500">{detail.customer.email ?? detail.customer.phone ?? ""}</div></div>
        <div><div className="text-xs font-medium uppercase tracking-wide text-slate-400">Job</div><div className="mt-1 font-semibold">{detail.job.label}</div><div className="text-slate-500">{[detail.job.address_line_1, detail.job.suburb, detail.job.state, detail.job.postcode].filter(Boolean).join(", ")}</div></div>
      </div>

      <div>
        <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Scope of works</div>
        <Card className="mt-2 border-0 bg-slate-50 shadow-none"><p className="text-sm leading-6 text-slate-700">{detail.version.customer_message}</p></Card>
      </div>

      <div>
        <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Quoted works</div>
        <div className="mt-2 divide-y divide-slate-100 border-y border-slate-200">
          {customerGroups.map((group) => (
            <div key={group.key} className="py-4 text-sm">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900">{group.title}</div>
                  <div className="mt-1 text-xs leading-5 text-slate-500">{group.description}</div>
                </div>
                <div className="shrink-0 font-semibold">{formatCents(group.totalCentsIncGst)}</div>
              </div>
            </div>
          ))}
        </div>
        {exportBlocked ? <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Customer grouping total does not match the immutable quote total. Export is blocked until this is resolved.</div> : null}
      </div>

      <div className="ml-auto max-w-sm space-y-2 text-sm">
        <TotalRow label="Subtotal ex GST" value={formatCents(detail.pricing.subtotal_cents_ex_gst)} />
        <TotalRow label="GST" value={formatCents(detail.pricing.gst_cents)} />
        <TotalRow label="Total" value={formatCents(detail.pricing.total_cents_inc_gst)} strong />
        {detail.pricing.deposit_cents_inc_gst > 0 ? <TotalRow label="Deposit" value={formatCents(detail.pricing.deposit_cents_inc_gst)} /> : null}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <h3 className="text-sm font-semibold text-slate-900">Download or share this quote</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">Files are created from this exact saved quote version. QuickQuote does not send customer email.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <Button variant="secondary" disabled={exportBlocked || exportBusy !== null} onClick={() => runExport("pdf", () => downloadCustomerQuotePdf(businessId, detail.version.id))}>
            <FileDown size={16} />{exportBusy === "pdf" ? "Preparing…" : "PDF"}
          </Button>
          <Button variant="secondary" disabled={exportBlocked || exportBusy !== null} onClick={() => runExport("jpeg", () => downloadCustomerQuoteJpeg(businessId, detail.version.id))}>
            <ImageDown size={16} />{exportBusy === "jpeg" ? "Preparing…" : "JPEG"}
          </Button>
          <Button disabled={exportBlocked || exportBusy !== null} onClick={() => runExport("share", async () => {
            const result = await shareCustomerQuoteFiles(businessId, detail.version.id);
            if (result === "downloaded") setShareNote("Native file sharing is unavailable on this device, so both files were downloaded instead.");
          })}>
            <Share2 size={16} />{exportBusy === "share" ? "Preparing…" : "Share"}
          </Button>
        </div>
        {exportError ? <div className="mt-3"><ErrorBanner message={exportError} /></div> : null}
        {shareNote ? <p className="mt-3 text-xs leading-5 text-slate-500">{shareNote}</p> : null}
      </div>

      {detail.version.assumptions.length > 0 ? <div><h3 className="text-sm font-semibold">Assumptions</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{detail.version.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      {detail.version.exclusions.length > 0 ? <div><h3 className="text-sm font-semibold">Exclusions</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{detail.version.exclusions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}

      <div className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">
        {detail.version.valid_until ? <div>Valid until {detail.version.valid_until}</div> : null}
        {detail.version.payment_terms_snapshot ? <div>{detail.version.payment_terms_snapshot}</div> : null}
        <div className="mt-2">Customer response is handled outside this Gate 4 download/share flow.</div>
      </div>
    </div>
  );
}

function Metric({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div><div className="text-xs text-slate-500">{label}</div><div className={`mt-1 ${strong ? "text-xl font-bold" : "font-semibold"}`}>{value}</div></div>;
}

function TotalRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "border-t border-slate-200 pt-2 text-base font-bold" : ""}`}><span className="text-slate-500">{label}</span><span>{value}</span></div>;
}
