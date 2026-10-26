import { customerQuoteTaxLabel } from "../../lib/customer-quote-pdf.ts";
import { CheckCircle2, Copy, FileDown, HelpCircle, ImageDown, Link2, LockKeyhole, Share2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Card, ErrorBanner, LoadingBlock, Page, PageHeader, Status } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { QuoteApprovalCard } from "../features/quote-desk/QuoteApprovalCard";
import { readContractorQuoteGate, type ContractorQuoteGate } from "../features/quote-desk/approval";
import { groupCustomerPricingLines } from "../features/quotes/customer-scope";
import { downloadCustomerQuoteJpeg, downloadCustomerQuotePdf, shareCustomerQuoteFiles } from "../features/quotes/customer-quote-export";
import {
  listQuoteCustomerResponses,
  listQuoteManualHandoffs,
  type QuoteManualHandoffEvidence,
  prepareCustomerResponseLink,
  recordManualQuoteHandoff,
  type ManualQuoteHandoff,
  type PreparedCustomerResponseLink,
  type QuoteCustomerResponseEvidence,
} from "../features/quotes/customer-response";
import { formatBasisPoints, formatCents } from "../lib/data";
import { loadQuoteDetail, type QuoteDetail } from "../lib/quote-detail";

export function QuoteDetailPage() {
  const { quoteId } = useParams();
  const { business } = useBusiness();
  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [mode, setMode] = useState<"internal" | "customer">("internal");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [responses, setResponses] = useState<QuoteCustomerResponseEvidence[]>([]);
  const [manualHandoffs, setManualHandoffs] = useState<QuoteManualHandoffEvidence[]>([]);
  const [gate, setGate] = useState<ContractorQuoteGate | null>(null);

  async function refreshGate() {
    if (!business || !detail) return;
    setGate(await readContractorQuoteGate(business.businessId, detail.version.id));
  }

  useEffect(() => {
    if (!business || !quoteId) return;
    setLoading(true);
    setError(null);
    void Promise.all([
      loadQuoteDetail(business.businessId, quoteId),
      listQuoteCustomerResponses(business.businessId, quoteId),
      listQuoteManualHandoffs(business.businessId, quoteId),
    ])
      .then(async ([loadedDetail, loadedResponses, loadedHandoffs]) => {
        const quoteGate = await readContractorQuoteGate(business.businessId, loadedDetail.version.id);
        setDetail(loadedDetail);
        setResponses(loadedResponses);
        setManualHandoffs(loadedHandoffs);
        setGate(quoteGate);
      })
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
          <div><strong className="block">Accepted version locked</strong><span className="mt-1 block text-xs leading-5 text-emerald-800">MakQuote will not silently modify or replace this accepted customer quote.</span></div>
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
          <CustomerResponsesCard responses={responses} />
          <ManualQuoteHandoffHistory handoffs={manualHandoffs} />
        </div>
      ) : (
        <CustomerPreview detail={detail} businessId={business.businessId} businessName={business.displayName} gate={gate} role={business.role} onChanged={refreshGate} />
      )}
    </Page>
  );
}

function CustomerPreview({ detail, businessId, businessName, gate, role, onChanged }: { detail: QuoteDetail; businessId: string; businessName: string; gate: ContractorQuoteGate | null; role: string; onChanged: () => Promise<void> }) {
  const customerGroups = useMemo(() => groupCustomerPricingLines(detail.lines), [detail.lines]);
  const groupedTotal = customerGroups.reduce((sum, group) => sum + group.totalCentsIncGst, 0);
  const totalsMatch = groupedTotal === detail.pricing.total_cents_inc_gst;
  const approved = gate?.enabled === true && gate.approval?.quoteVersionId === detail.version.id;
  const exportBlocked = !totalsMatch || !approved;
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
      {gate ? <QuoteApprovalCard businessId={businessId} versionId={detail.version.id} quoteStatus={detail.quote.status} gate={gate} canApprove={role === "owner" || role === "admin"} totalsMatch={totalsMatch} onChanged={onChanged} /> : <LoadingBlock label="Checking quote delivery approval…" />}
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
                <div className="shrink-0 font-semibold">{formatCents(group.totalCentsIncGst)}<div className="text-xs font-normal text-slate-500">{customerQuoteTaxLabel({ calculation: { gstCents: detail.pricing.gst_cents } })}</div></div>
              </div>
            </div>
          ))}
        </div>
        {!totalsMatch ? <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Customer document total does not match the saved immutable quote total. Contact the estimator before approval.</div> : null}
      </div>

      <div className="ml-auto max-w-sm space-y-2 text-sm">
        <TotalRow label="Subtotal ex GST" value={formatCents(detail.pricing.subtotal_cents_ex_gst)} />
        <TotalRow label="GST" value={formatCents(detail.pricing.gst_cents)} />
        <TotalRow label="Total" value={formatCents(detail.pricing.total_cents_inc_gst)} strong />
        {detail.pricing.deposit_cents_inc_gst > 0 ? <TotalRow label="Deposit" value={formatCents(detail.pricing.deposit_cents_inc_gst)} /> : null}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <h3 className="text-sm font-semibold text-slate-900">Download or share this quote</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">Customer export and sharing are disabled until the exact quote version is approved. MakQuote does not automatically send customer email.</p>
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

      {approved && detail.quote.status !== "accepted" && detail.quote.status !== "declined" ? (
        <CustomerResponseLinkPanel detail={detail} businessId={businessId} />
      ) : null}

      {detail.version.assumptions.length > 0 ? <div><h3 className="text-sm font-semibold">Assumptions</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{detail.version.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      {detail.version.exclusions.length > 0 ? <div><h3 className="text-sm font-semibold">Exclusions</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{detail.version.exclusions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}

      <div className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">
        {detail.version.valid_until ? <div>Valid until {detail.version.valid_until}</div> : null}
        {detail.version.payment_terms_snapshot ? <div>{detail.version.payment_terms_snapshot}</div> : null}
      </div>
    </div>
  );
}

function CustomerResponseLinkPanel({ detail, businessId }: { detail: QuoteDetail; businessId: string }) {
  const [name, setName] = useState(detail.customer.display_name);
  const [email, setEmail] = useState(detail.customer.email ?? "");
  const [prepared, setPrepared] = useState<PreparedCustomerResponseLink | null>(null);
  const [handoff, setHandoff] = useState<ManualQuoteHandoff | null>(null);
  const [channel, setChannel] = useState<ManualQuoteHandoff["channel"]>("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const createLink = async () => {
    setHandoff(null);
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      setPrepared(await prepareCustomerResponseLink({
        businessId,
        quoteVersionId: detail.version.id,
        recipientName: name,
        recipientEmail: email,
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Customer response link could not be created");
    } finally {
      setBusy(false);
    }
  };

  const recordSent = async () => {
    if (!prepared || handoff) return;
    setBusy(true); setError(null);
    try {
      setHandoff(await recordManualQuoteHandoff({
        businessId, responseTokenId: prepared.tokenId,
        quoteVersionId: detail.version.id, channel,
      }));
      setNote("Manual customer handoff has been recorded for this quote version.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record customer handoff");
    } finally { setBusy(false); }
  };

  const copyLink = async () => {
    if (!prepared) return;
    await navigator.clipboard.writeText(prepared.url);
    setNote("Secure response link copied.");
  };

  const shareLink = async () => {
    if (!prepared) return;
    if (typeof navigator.share !== "function") {
      await copyLink();
      return;
    }
    try {
      await navigator.share({
        title: `MakQuote Q-${String(detail.quote.quote_number).padStart(4, "0")}`,
        text: `Open and respond to quote version ${detail.version.version_number} from this secure link.`,
        url: prepared.url,
      });
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) throw cause;
    }
  };

  return (
    <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4">
      <h3 className="flex items-center gap-2 text-sm font-extrabold"><Link2 size={17} /> Customer response link</h3>
      <p className="mt-1 text-xs leading-5 text-slate-600">Creates a 14-day secure link for this exact saved version. Accept, Decline and Question are recorded permanently.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold text-slate-700">Customer name<input className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base" value={name} maxLength={160} onChange={(event) => setName(event.target.value)} /></label>
        <label className="text-xs font-bold text-slate-700">Customer email<input className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base" type="email" value={email} maxLength={240} onChange={(event) => setEmail(event.target.value)} /></label>
      </div>
      <Button className="mt-3 w-full" disabled={busy || name.trim().length < 2 || !email.includes("@")} onClick={() => void createLink()}>
        <Link2 size={16} />{busy ? "Creating secure link…" : "Create response link"}
      </Button>
      {prepared ? (
        <div className="mt-3 space-y-3 rounded-xl border border-emerald-200 bg-white p-3">
          <div className="text-xs font-semibold text-emerald-800">Ready for {prepared.recipientEmail}. Expires {new Date(prepared.expiresAt).toLocaleString("en-AU")}.</div>
          <textarea className="min-h-20 w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs" readOnly value={prepared.url} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void copyLink()}><Copy size={16} /> Copy</Button>
            <Button onClick={() => void shareLink()}><Share2 size={16} /> Share link</Button>
          </div>
          <p className="text-[11px] leading-4 text-slate-500">Creating or copying the link does not send it. After you share it with the intended customer, record the handoff below. MakQuote stores only the token hash.</p>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-sm font-bold text-slate-900">Delivery confirmation</p>
            {handoff ? (
              <p className="text-xs text-emerald-800">Recorded as {handoff.channel} at {new Date(handoff.recordedAt).toLocaleString("en-AU")}. This is operator-confirmed delivery, not proof the customer read it.</p>
            ) : (
              <>
                <label className="block text-xs font-bold text-slate-700">How did you send the customer link?
                  <select className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm" value={channel}
                    onChange={(event) => setChannel(event.target.value as ManualQuoteHandoff["channel"])}>
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                    <option value="messaging">Messaging app</option>
                    <option value="in_person">In person</option>
                  </select>
                </label>
                <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void recordSent()}>
                  {busy ? "Recording…" : "I have sent this customer quote link"}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
      {error ? <div className="mt-3"><ErrorBanner message={error} /></div> : null}
      {note ? <p className="mt-3 text-xs text-slate-600">{note}</p> : null}
    </div>
  );
}

function CustomerResponsesCard({ responses }: { responses: QuoteCustomerResponseEvidence[] }) {
  return (
    <Card>
      <h2 className="text-sm font-semibold">Customer responses</h2>
      {responses.length === 0 ? <p className="mt-2 text-xs leading-5 text-slate-500">No customer response has been recorded yet.</p> : (
        <div className="mt-3 divide-y divide-slate-100">
          {responses.map((response) => (
            <div key={response.responseId} className="flex items-start gap-3 py-3 text-sm">
              <div className="mt-0.5 shrink-0">{response.responseType === "accept" ? <CheckCircle2 className="text-emerald-600" size={18} /> : response.responseType === "decline" ? <XCircle className="text-red-600" size={18} /> : <HelpCircle className="text-amber-600" size={18} />}</div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold capitalize">{response.responseType} · version {response.versionNumber}</div>
                <div className="mt-0.5 text-xs text-slate-500">{response.responderName} · {response.responderEmail} · {new Date(response.recordedAt).toLocaleString("en-AU")}</div>
                {response.question ? <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm leading-5 text-slate-700">{response.question}</p> : null}
                <div className="mt-1 break-all font-mono text-[10px] text-slate-400">Version {response.quoteVersionId}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Metric({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div><div className="text-xs text-slate-500">{label}</div><div className={`mt-1 ${strong ? "text-xl font-bold" : "font-semibold"}`}>{value}</div></div>;
}

function TotalRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "border-t border-slate-200 pt-2 text-base font-bold" : ""}`}><span className="text-slate-500">{label}</span><span>{value}</span></div>;
}


function ManualQuoteHandoffHistory({ handoffs }: { handoffs: QuoteManualHandoffEvidence[] }) {
  return (
    <Card>
      <h2 className="text-sm font-semibold">Customer delivery confirmations</h2>
      <p className="mt-1 text-xs leading-5 text-slate-500">Operator-confirmed handoffs, not third-party email/SMS delivery receipts.</p>
      {handoffs.length === 0 ? (
        <p className="mt-3 text-xs text-amber-700">No manual customer handoff has been confirmed for this quote.</p>
      ) : (
        <div className="mt-3 divide-y divide-slate-100">
          {handoffs.map((handoff) => (
            <div key={handoff.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="font-medium capitalize">{handoff.channel.replace("_", " ")}</span>
              <span className="text-xs text-slate-500">{new Date(handoff.recorded_at).toLocaleString("en-AU")}</span>
              <span className="font-mono text-[10px] text-slate-400">v:{handoff.quote_version_id.slice(0, 8)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
