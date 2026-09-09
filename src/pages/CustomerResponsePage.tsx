import { CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  assertPublicCustomerQuoteBundle,
  isValidCustomerResponseToken,
  type PublicCustomerResponseView,
} from "../../lib/customer-response.ts";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, QuickQuoteMark, Textarea } from "../components/ui";
import { loadPublicCustomerResponse, submitPublicCustomerResponse } from "../features/quotes/customer-response";

type Action = "accept" | "decline" | "question";

function money(cents: number): string {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
}

function quoteLabel(value: number | string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `Q-${String(Math.trunc(numeric)).padStart(4, "0")}` : `Q-${String(value)}`;
}

function extractToken(): string {
  const token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token") ?? "";
  return isValidCustomerResponseToken(token) ? token : "";
}

export function CustomerResponsePage() {
  const token = useMemo(extractToken, []);
  const [view, setView] = useState<PublicCustomerResponseView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [question, setQuestion] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const requestKey = useRef(crypto.randomUUID());

  const load = async () => {
    if (!token) throw new Error("Customer quote link is unavailable or expired");
    const result = await loadPublicCustomerResponse(token);
    assertPublicCustomerQuoteBundle(result.bundle);
    setView(result);
    setName((current) => current || result.recipientName);
    setEmail((current) => current || result.recipientEmail);
  };

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Customer quote link is unavailable or expired"))
      .finally(() => setLoading(false));
  }, [token]);

  const terminal = view?.responses.find((response) => response.responseType === "accept" || response.responseType === "decline");
  const groups = useMemo(() => {
    if (!view) return [];
    let works = 0;
    let disposal = 0;
    let additional = 0;
    for (const line of view.bundle.lines) {
      if (line.itemType === "disposal") disposal += line.lineTotalCentsIncGst;
      else if (["material", "labour", "equipment"].includes(line.itemType)) works += line.lineTotalCentsIncGst;
      else additional += line.lineTotalCentsIncGst;
    }
    return [
      works > 0 ? { title: "Paving works - supply, preparation & installation", total: works } : null,
      disposal > 0 ? { title: "Removal & waste disposal", total: disposal } : null,
      additional > 0 ? { title: "Additional quoted works", total: additional } : null,
    ].filter((group): group is { title: string; total: number } => group !== null);
  }, [view]);

  const submit = async () => {
    if (!action) return;
    if (action === "accept" && !confirmed) {
      setError("Confirm that you accept this exact quote version");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await submitPublicCustomerResponse({
        token,
        responseType: action,
        responderName: name,
        responderEmail: email,
        question: action === "question" ? question : undefined,
        idempotencyKey: requestKey.current,
      });
      setSuccess(action === "accept"
        ? "Quote accepted. Your response has been permanently recorded against this version."
        : action === "decline"
          ? "Quote declined. Your response has been recorded."
          : "Question sent. Your response has been recorded against this quote version.");
      requestKey.current = crypto.randomUUID();
      setAction(null);
      setConfirmed(false);
      setQuestion("");
      await load();
      if (result.quoteVersionId !== view?.bundle.quote.versionId) {
        throw new Error("Recorded response did not match the quote version shown");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Customer response could not be recorded");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="mx-auto max-w-3xl px-4 py-8"><LoadingBlock label="Opening secure quote…" /></div>;
  if (error && !view) return <div className="mx-auto max-w-2xl px-4 py-8"><ErrorBanner message={error} /></div>;
  if (!view) return null;

  const { bundle } = view;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
      <header className="mb-5 flex items-center gap-3">
        <QuickQuoteMark size={40} />
        <div><h1 className="text-xl font-extrabold">{bundle.business.displayName}</h1><p className="text-sm text-slate-500">Secure customer quote</p></div>
      </header>

      {success ? <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{success}</div> : null}
      {error ? <ErrorBanner message={error} /> : null}
      {terminal ? (
        <div className={`mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${terminal.responseType === "accept" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
          {terminal.responseType === "accept" ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
          This exact quote version was {terminal.responseType === "accept" ? "accepted" : "declined"} on {new Date(terminal.recordedAt).toLocaleString("en-AU")}.
        </div>
      ) : null}

      <Card className="space-y-5 sm:p-6">
        <div className="border-b border-slate-200 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div><div className="text-2xl font-extrabold">{quoteLabel(bundle.quote.quoteNumber)}</div><div className="mt-1 text-sm text-slate-500">Version {bundle.quote.versionNumber}</div></div>
            <div className="text-right text-xs text-slate-500">Saved version ID<div className="mt-1 max-w-36 break-all font-mono">{bundle.quote.versionId}</div></div>
          </div>
        </div>

        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Prepared for</div><div className="mt-1 font-semibold">{bundle.customer.displayName}</div><div className="text-slate-500">{bundle.customer.email ?? bundle.customer.phone ?? ""}</div></div>
          <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Job</div><div className="mt-1 font-semibold">{bundle.job.label}</div><div className="text-slate-500">{[bundle.job.addressLine1, bundle.job.suburb, bundle.job.state, bundle.job.postcode].filter(Boolean).join(", ")}</div></div>
        </div>

        <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Scope of works</div><p className="mt-2 text-sm leading-6 text-slate-700">{bundle.document.customerMessage}</p></div>

        <div className="divide-y divide-slate-100 border-y border-slate-200">
          {groups.map((group) => <div key={group.title} className="flex items-start justify-between gap-4 py-4 text-sm"><span className="font-semibold">{group.title}</span><span className="shrink-0 font-semibold">{money(group.total)}</span></div>)}
        </div>

        <div className="ml-auto max-w-sm space-y-2 text-sm">
          <div className="flex justify-between gap-4"><span className="text-slate-500">Subtotal ex GST</span><span>{money(bundle.calculation.subtotalCentsExGst)}</span></div>
          <div className="flex justify-between gap-4"><span className="text-slate-500">GST</span><span>{money(bundle.calculation.gstCents)}</span></div>
          <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 text-base font-extrabold"><span>Total</span><span>{money(bundle.calculation.totalCentsIncGst)}</span></div>
          {bundle.calculation.depositCentsIncGst > 0 ? <div className="flex justify-between gap-4"><span className="text-slate-500">Deposit</span><span>{money(bundle.calculation.depositCentsIncGst)}</span></div> : null}
        </div>

        {bundle.document.assumptions.length ? <div><h2 className="text-sm font-bold">Assumptions</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{bundle.document.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
        {bundle.document.exclusions.length ? <div><h2 className="text-sm font-bold">Exclusions</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{bundle.document.exclusions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
        <div className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">
          {bundle.document.validUntil ? <div>Valid until {bundle.document.validUntil}</div> : null}
          {bundle.document.paymentTerms ? <div>{bundle.document.paymentTerms}</div> : null}
        </div>
      </Card>

      {!terminal ? (
        <Card className="mt-5 sm:p-6">
          <h2 className="text-lg font-extrabold">Your response</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">Your response will be permanently attached to quote version {bundle.quote.versionNumber}.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Button onClick={() => { setAction("accept"); setSuccess(null); }}><CheckCircle2 size={17} /> Accept</Button>
            <Button variant="danger" onClick={() => { setAction("decline"); setSuccess(null); }}><XCircle size={17} /> Decline</Button>
            <Button variant="secondary" onClick={() => { setAction("question"); setSuccess(null); }}><HelpCircle size={17} /> Question</Button>
          </div>

          {action ? (
            <div className="mt-5 space-y-4 border-t border-slate-200 pt-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Your name"><Input value={name} maxLength={160} onChange={(event) => setName(event.target.value)} /></Field>
                <Field label="Your email" hint="Use the email address this link was prepared for."><Input type="email" value={email} maxLength={240} onChange={(event) => setEmail(event.target.value)} /></Field>
              </div>
              {action === "question" ? <Field label="Your question"><Textarea value={question} maxLength={2000} onChange={(event) => setQuestion(event.target.value)} /></Field> : null}
              {action === "accept" ? <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm leading-6"><input className="mt-1 size-5" type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I accept quote {quoteLabel(bundle.quote.quoteNumber)}, version {bundle.quote.versionNumber}, for {money(bundle.calculation.totalCentsIncGst)}.</span></label> : null}
              {action === "decline" ? <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Confirming will decline this exact quote version. No quote values will be changed.</p> : null}
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" disabled={busy} onClick={() => { setAction(null); setError(null); }}>Cancel</Button>
                <Button variant={action === "decline" ? "danger" : "primary"} disabled={busy} onClick={() => void submit()}>{busy ? "Recording…" : action === "accept" ? "Confirm acceptance" : action === "decline" ? "Confirm decline" : "Send question"}</Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}
    </main>
  );
}

