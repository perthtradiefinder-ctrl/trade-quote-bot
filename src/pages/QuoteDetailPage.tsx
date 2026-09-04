import { LockKeyhole, MailCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Card, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useAuth } from "../features/auth/AuthProvider";
import { useBusiness } from "../features/business/BusinessProvider";
import { groupCustomerPricingLines } from "../features/quotes/customer-scope";
import { formatBasisPoints, formatCents } from "../lib/data";
import { loadQuoteDetail, type QuoteDetail } from "../lib/quote-detail";

export function QuoteDetailPage() {
  const { quoteId } = useParams();
  const { session } = useAuth();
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
  if (error || !detail || !business) return <Page>{error ? <ErrorBanner message={error} /> : null}</Page>;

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
        <div className="space-y-4">
          <DeliveryPanel
            detail={detail}
            businessId={business.businessId}
            accessToken={session?.access_token ?? null}
            onSent={() => setDetail((current) => current ? { ...current, quote: { ...current.quote, status: "sent" } } : current)}
          />
          <CustomerPreview detail={detail} businessName={business.displayName ?? "QuickQuote"} />
        </div>
      )}
    </Page>
  );
}

function DeliveryPanel({ detail, businessId, accessToken, onSent }: { detail: QuoteDetail; businessId: string; accessToken: string | null; onSent: () => void }) {
  const customerGroups = useMemo(() => groupCustomerPricingLines(detail.lines), [detail.lines]);
  const groupedTotal = customerGroups.reduce((sum, group) => sum + group.totalCentsIncGst, 0);
  const totalsMatch = groupedTotal === detail.pricing.total_cents_inc_gst;
  const [recipientName, setRecipientName] = useState(detail.customer.display_name);
  const [recipientEmail, setRecipientEmail] = useState(detail.customer.email ?? "");
  const [attemptKey, setAttemptKey] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const canSend = Boolean(
    accessToken
    && totalsMatch
    && detail.quote.status !== "accepted"
    && recipientName.trim().length >= 2
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim())
    && !sending,
  );

  async function sendQuote(): Promise<void> {
    if (!canSend || !accessToken) return;
    const idempotencyKey = attemptKey ?? crypto.randomUUID();
    if (!attemptKey) setAttemptKey(idempotencyKey);
    setSending(true);
    setDeliveryError(null);
    setSent(false);

    try {
      const response = await fetch("/api/send-quote", {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          businessId,
          quoteVersionId: detail.version.id,
          idempotencyKey,
          recipientName: recipientName.trim(),
          recipientEmail: recipientEmail.trim().toLowerCase(),
        }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; status?: string };
      if (!response.ok || body.status !== "sent") throw new Error(body.error ?? "Quote email could not be sent");
      setSent(true);
      setAttemptKey(null);
      onSent();
    } catch (cause) {
      setDeliveryError(cause instanceof Error ? cause.message : "Quote email could not be sent");
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <div className="flex items-start gap-3">
        <MailCheck size={20} className="mt-0.5 shrink-0 text-slate-700" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Customer delivery</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">Sending creates or reuses the immutable PDF for this saved version, emails that exact PDF, and creates an expiring secure customer link.</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-600">Recipient name<input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-500" disabled={sending} /></label>
        <label className="text-xs font-medium text-slate-600">Recipient email<input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-500" disabled={sending} /></label>
      </div>

      {!totalsMatch ? <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Customer grouping total does not match the immutable quote total. Sending is blocked.</div> : null}
      {deliveryError ? <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{deliveryError}</div> : null}
      {sent ? <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Quote email sent. The secure customer link now points to this exact saved version.</div> : null}

      <div className="mt-4"><Button onClick={() => void sendQuote()} disabled={!canSend}>{sending ? "Sending…" : detail.quote.status === "sent" ? "Send quote again" : "Send quote"}</Button></div>
      {attemptKey && deliveryError ? <p className="mt-2 text-[11px] leading-5 text-slate-400">Retry will reuse the same delivery attempt to avoid a duplicate email.</p> : null}
    </Card>
  );
}

function CustomerPreview({ detail, businessName }: { detail: QuoteDetail; businessName: string }) {
  const customerGroups = useMemo(() => groupCustomerPricingLines(detail.lines), [detail.lines]);
  const groupedTotal = customerGroups.reduce((sum, group) => sum + group.totalCentsIncGst, 0);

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
        {groupedTotal !== detail.pricing.total_cents_inc_gst ? <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Customer grouping total does not match the immutable quote total. Sending is blocked until this is resolved.</div> : null}
      </div>

      <div className="ml-auto max-w-sm space-y-2 text-sm">
        <TotalRow label="Subtotal ex GST" value={formatCents(detail.pricing.subtotal_cents_ex_gst)} />
        <TotalRow label="GST" value={formatCents(detail.pricing.gst_cents)} />
        <TotalRow label="Total" value={formatCents(detail.pricing.total_cents_inc_gst)} strong />
        {detail.pricing.deposit_cents_inc_gst > 0 ? <TotalRow label="Deposit" value={formatCents(detail.pricing.deposit_cents_inc_gst)} /> : null}
      </div>

      {detail.version.assumptions.length > 0 ? <div><h3 className="text-sm font-semibold">Assumptions</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{detail.version.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      {detail.version.exclusions.length > 0 ? <div><h3 className="text-sm font-semibold">Exclusions</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{detail.version.exclusions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}

      <div className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">
        {detail.version.valid_until ? <div>Valid until {detail.version.valid_until}</div> : null}
        {detail.version.payment_terms_snapshot ? <div>{detail.version.payment_terms_snapshot}</div> : null}
      </div>
      <div className="grid grid-cols-3 gap-2"><Button variant="secondary" disabled>Question</Button><Button variant="secondary" disabled>Decline</Button><Button disabled>Accept</Button></div>
      <p className="text-center text-[11px] text-slate-400">Preview only. Customer response actions belong to Gate 5.</p>
    </div>
  );
}

function Metric({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div><div className="text-xs text-slate-500">{label}</div><div className={`mt-1 ${strong ? "text-xl font-bold" : "font-semibold"}`}>{value}</div></div>;
}

function TotalRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "border-t border-slate-200 pt-2 text-base font-bold" : ""}`}><span className="text-slate-500">{label}</span><span>{value}</span></div>;
}
