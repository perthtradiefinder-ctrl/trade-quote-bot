import { CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  assertPublicCustomerQuoteBundle,
  isValidCustomerResponseToken,
  type PublicCustomerResponseView,
} from "../../lib/customer-response.ts";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, QuickQuoteMark, Textarea } from "../components/ui";
import { loadPublicCustomerResponse, loadPublicQuoteAsset, loadPublicQuoteVisualAsset, submitPublicCustomerResponse } from "../features/quotes/customer-response";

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
function bool(value: boolean | undefined, fallback = true): boolean { return typeof value === "boolean" ? value : fallback; }
function safeHex(value: unknown, fallback: string): string { return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value) ? value : fallback; }
function visualSpecLines(value: Record<string, unknown> | undefined): string[] {
  if (!value) return [];
  const clean = (v: unknown) => typeof v === "string" ? v.trim() : "";
  const main = [clean(value.product), clean(value.size), clean(value.mainColour), clean(value.pattern)].filter(Boolean).join(" · ");
  const lines = main ? [main] : [];
  const border = value.border && typeof value.border === "object" ? value.border as Record<string, unknown> : null;
  if (border?.enabled === true) lines.push(`Border: ${clean(border.colour)} · ${String(border.courses ?? "")} course(s) · ${clean(border.position)}`);
  return lines;
}

export function CustomerResponsePage() {
  const token = useMemo(extractToken, []);
  const [view, setView] = useState<PublicCustomerResponseView | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [conceptUrl, setConceptUrl] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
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
    void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Customer quote link is unavailable or expired")).finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    if (!view) return () => undefined;
    const p = view.bundle.presentation ?? {};
    const tasks: Array<Promise<void>> = [];
    if (view.bundle.visual && bool(p.includeHeroImage) && view.bundle.visual.hasConceptImage) tasks.push(loadPublicQuoteVisualAsset(token, "concept").then((url) => { urls.push(url); if (active) setConceptUrl(url); }));
    if (view.bundle.visual && bool(p.includeBeforePhoto, false) && view.bundle.visual.hasBeforePhoto) tasks.push(loadPublicQuoteVisualAsset(token, "before").then((url) => { urls.push(url); if (active) setBeforeUrl(url); }));
    if (view.bundle.branding?.hasLogo) tasks.push(loadPublicQuoteAsset(token, "logo").then((url) => { urls.push(url); if (active) setLogoUrl(url); }));
    void Promise.all(tasks).catch(() => undefined);
    return () => { active = false; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [view?.bundle.quote.versionId, token]);

  const terminal = view?.responses.find((response) => response.responseType === "accept" || response.responseType === "decline");
  const groups = useMemo(() => {
    if (!view) return [];
    let works = 0, disposal = 0, additional = 0;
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
    if (action === "accept" && !confirmed) { setError("Confirm that you accept this exact quote version"); return; }
    setBusy(true); setError(null);
    try {
      const result = await submitPublicCustomerResponse({ token, responseType: action, responderName: name, responderEmail: email, question: action === "question" ? question : undefined, idempotencyKey: requestKey.current });
      setSuccess(action === "accept" ? "Quote accepted. Your response has been permanently recorded against this version." : action === "decline" ? "Quote declined. Your response has been recorded." : "Question sent. Your response has been recorded against this quote version.");
      requestKey.current = crypto.randomUUID(); setAction(null); setConfirmed(false); setQuestion(""); await load();
      if (result.quoteVersionId !== view?.bundle.quote.versionId) throw new Error("Recorded response did not match the quote version shown");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Customer response could not be recorded"); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="mx-auto max-w-3xl px-4 py-8"><LoadingBlock label="Opening secure quote…" /></div>;
  if (error && !view) return <div className="mx-auto max-w-2xl px-4 py-8"><ErrorBanner message={error} /></div>;
  if (!view) return null;

  const { bundle } = view;
  const p = bundle.presentation ?? {};
  const brand = bundle.branding ?? {};
  const primary = safeHex(brand.primaryColor, "#1F2328");
  const accent = safeHex(brand.accentColor, "#FF6400");
  const displayName = brand.displayName || bundle.business.displayName;
  const showProject = bool(p.includeProjectDetails);
  const showProducts = bool(p.includeSelectedProducts);
  const showScope = bool(p.includeScope);
  const showInclusions = bool(p.includeInclusions);
  const showExclusions = bool(p.includeExclusions);
  const showSummary = bool(p.includeQuoteSummary);
  const showTerms = bool(p.includeTerms);
  const showCustom = bool(p.includeCustomNotes, false) && Boolean(p.customNotes?.trim());
  const total = bundle.calculation.totalCentsIncGst;
  const deposit = bundle.calculation.depositCentsIncGst;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
      <div className="mb-4 h-2 rounded-full" style={{ backgroundColor: accent }} />
      <header className="mb-5 flex items-center gap-3">
        {logoUrl ? <img src={logoUrl} alt={`${displayName} logo`} className="h-14 w-14 rounded-xl object-contain" /> : <QuickQuoteMark size={40} />}
        <div><h1 className="text-xl font-extrabold" style={{ color: primary }}>{displayName}</h1>{brand.tagline ? <p className="text-sm font-semibold" style={{ color: accent }}>{brand.tagline}</p> : <p className="text-sm text-slate-500">Secure customer quote</p>}</div>
      </header>

      {success ? <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{success}</div> : null}
      {error ? <ErrorBanner message={error} /> : null}
      {terminal ? <div className={`mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${terminal.responseType === "accept" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{terminal.responseType === "accept" ? <CheckCircle2 size={20} /> : <XCircle size={20} />}This exact quote version was {terminal.responseType === "accept" ? "accepted" : "declined"} on {new Date(terminal.recordedAt).toLocaleString("en-AU")}.</div> : null}

      <Card className="space-y-5 sm:p-6">
        <div className="border-b border-slate-200 pb-4"><div className="flex items-start justify-between gap-4"><div><div className="text-2xl font-extrabold">{quoteLabel(bundle.quote.quoteNumber)}</div><div className="mt-1 text-sm text-slate-500">Version {bundle.quote.versionNumber}</div></div><div className="text-right text-xs text-slate-500">Saved version ID<div className="mt-1 max-w-36 break-all font-mono">{bundle.quote.versionId}</div></div></div></div>
        {conceptUrl ? <div><img src={conceptUrl} alt="Approved paving concept" className="w-full rounded-xl border border-slate-200" />{bundle.visual?.disclaimer ? <p className="mt-2 text-xs leading-5 text-slate-500">{bundle.visual.disclaimer}</p> : null}</div> : null}
        {beforeUrl ? <div><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Before</div><img src={beforeUrl} alt="Original site" className="w-full rounded-xl border border-slate-200" /></div> : null}
        {showProject ? <div className="grid gap-4 text-sm sm:grid-cols-2"><div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Prepared for</div><div className="mt-1 font-semibold">{bundle.customer.displayName}</div><div className="text-slate-500">{bundle.customer.email ?? bundle.customer.phone ?? ""}</div></div><div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Job</div><div className="mt-1 font-semibold">{bundle.job.label}</div><div className="text-slate-500">{[bundle.job.addressLine1, bundle.job.suburb, bundle.job.state, bundle.job.postcode].filter(Boolean).join(", ")}</div></div></div> : null}
        {showProducts && bundle.visual?.visualSpec ? <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Selected paving</div><ul className="mt-2 space-y-1 text-sm leading-6 text-slate-700">{visualSpecLines(bundle.visual.visualSpec).map((line) => <li key={line}>{line}</li>)}</ul></div> : null}
        {showScope ? <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Scope of works</div><p className="mt-2 text-sm leading-6 text-slate-700">{bundle.document.customerMessage}</p></div> : null}
        {showInclusions ? <div className="divide-y divide-slate-100 border-y border-slate-200">{groups.map((group) => <div key={group.title} className="flex items-start justify-between gap-4 py-4 text-sm"><span className="font-semibold">{group.title}</span><span className="shrink-0 font-semibold">{money(group.total)}</span></div>)}</div> : null}
        <div className="ml-auto max-w-sm space-y-2 text-sm">
          {showSummary && bool(p.showSubtotalExGst) ? <div className="flex justify-between gap-4"><span className="text-slate-500">Subtotal ex GST</span><span>{money(bundle.calculation.subtotalCentsExGst)}</span></div> : null}
          {showSummary && bool(p.showGst) ? <div className="flex justify-between gap-4"><span className="text-slate-500">GST</span><span>{money(bundle.calculation.gstCents)}</span></div> : null}
          <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 text-base font-extrabold"><span>Total</span><span>{money(total)}</span></div>
          {showSummary && bool(p.showDepositAndBalance) && deposit > 0 ? <><div className="flex justify-between gap-4"><span className="text-slate-500">Deposit</span><span>{money(deposit)}</span></div><div className="flex justify-between gap-4"><span className="text-slate-500">Balance</span><span>{money(total - deposit)}</span></div></> : null}
        </div>
        {showExclusions && bundle.document.assumptions.length ? <div><h2 className="text-sm font-bold">Assumptions</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{bundle.document.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
        {showExclusions && bundle.document.exclusions.length ? <div><h2 className="text-sm font-bold">Exclusions</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{bundle.document.exclusions.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
        {showCustom ? <div><h2 className="text-sm font-bold">Note</h2><p className="mt-2 text-sm leading-6 text-slate-600">{p.customNotes}</p></div> : null}
        {showTerms ? <div className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">{bundle.document.validUntil ? <div>Valid until {bundle.document.validUntil}</div> : null}{bundle.document.paymentTerms ? <div>{bundle.document.paymentTerms}</div> : null}</div> : null}
      </Card>

      {!terminal ? <Card className="mt-5 sm:p-6"><h2 className="text-lg font-extrabold">Your response</h2><p className="mt-1 text-sm leading-6 text-slate-500">Your response will be permanently attached to quote version {bundle.quote.versionNumber}.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><Button onClick={() => { setAction("accept"); setSuccess(null); }}><CheckCircle2 size={17} /> Accept</Button><Button variant="danger" onClick={() => { setAction("decline"); setSuccess(null); }}><XCircle size={17} /> Decline</Button><Button variant="secondary" onClick={() => { setAction("question"); setSuccess(null); }}><HelpCircle size={17} /> Question</Button></div>{action ? <div className="mt-5 space-y-4 border-t border-slate-200 pt-5"><div className="grid gap-4 sm:grid-cols-2"><Field label="Your name"><Input value={name} maxLength={160} onChange={(event) => setName(event.target.value)} /></Field><Field label="Your email" hint="Use the email address this link was prepared for."><Input type="email" value={email} maxLength={240} onChange={(event) => setEmail(event.target.value)} /></Field></div>{action === "question" ? <Field label="Your question"><Textarea value={question} maxLength={2000} onChange={(event) => setQuestion(event.target.value)} /></Field> : null}{action === "accept" ? <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm leading-6"><input className="mt-1 size-5" type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I accept quote {quoteLabel(bundle.quote.quoteNumber)}, version {bundle.quote.versionNumber}, for {money(total)}.</span></label> : null}{action === "decline" ? <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Confirming will decline this exact quote version. No quote values will be changed.</p> : null}<div className="grid grid-cols-2 gap-3"><Button variant="secondary" disabled={busy} onClick={() => { setAction(null); setError(null); }}>Cancel</Button><Button variant={action === "decline" ? "danger" : "primary"} disabled={busy} onClick={() => void submit()}>{busy ? "Recording…" : action === "accept" ? "Confirm acceptance" : action === "decline" ? "Confirm decline" : "Send question"}</Button></div></div> : null}</Card> : null}
    </main>
  );
}
