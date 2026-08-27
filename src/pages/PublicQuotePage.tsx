import { FileDown, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { formatCents } from "../lib/data";

type PublicQuote = {
  business: {
    displayName: string;
    legalName: string | null;
    abn: string | null;
    contactName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    suburb: string | null;
    state: string | null;
    postcode: string | null;
    website: string | null;
  };
  customer: { displayName: string };
  job: {
    label: string;
    addressLine1: string | null;
    suburb: string | null;
    state: string | null;
    postcode: string | null;
  };
  quote: { quoteNumber: number | string; versionNumber: number; createdAt: string };
  document: {
    customerMessage: string;
    assumptions: string[];
    exclusions: string[];
    paymentTerms: string | null;
    validUntil: string | null;
  };
  calculation: {
    subtotalCentsExGst: number;
    gstCents: number;
    totalCentsIncGst: number;
    depositCentsIncGst: number;
  };
  groups: Array<{
    key: string;
    title: string;
    description: string;
    totalCentsIncGst: number;
  }>;
};

type PublicQuoteResponse = {
  quote: PublicQuote;
  expiresAt: string;
  pdfUrl: string;
};

function quoteLabel(value: number | string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `Q-${String(Math.trunc(numeric)).padStart(4, "0")}` : `Q-${String(value)}`;
}

function joinAddress(parts: Array<string | null>): string {
  return parts.filter(Boolean).join(", ");
}

export function PublicQuotePage() {
  const { token } = useParams();
  const [result, setResult] = useState<PublicQuoteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    if (!token) {
      setError("This quote link is unavailable.");
      setLoading(false);
      return () => controller.abort();
    }

    void fetch(`/api/public-quote?token=${encodeURIComponent(token)}`, {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      const body = await response.json().catch(() => ({})) as PublicQuoteResponse & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "This quote link is unavailable.");
      setResult(body);
    }).catch((cause) => {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setError(cause instanceof Error ? cause.message : "This quote link is unavailable.");
    }).finally(() => setLoading(false));

    return () => controller.abort();
  }, [token]);

  if (loading) {
    return <main className="min-h-screen bg-slate-100 px-4 py-10"><div className="mx-auto max-w-3xl rounded-3xl bg-white p-8 text-sm text-slate-500 shadow-sm">Loading secure quote…</div></main>;
  }

  if (error || !result) {
    return (
      <main className="min-h-screen bg-slate-100 px-4 py-10">
        <div className="mx-auto max-w-xl rounded-3xl bg-white p-8 text-center shadow-sm">
          <ShieldCheck className="mx-auto text-slate-400" size={30} />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Quote unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">{error ?? "This secure quote link is no longer available."}</p>
        </div>
      </main>
    );
  }

  const { quote, pdfUrl } = result;
  const businessAddress = joinAddress([quote.business.addressLine1, quote.business.addressLine2, quote.business.suburb, quote.business.state, quote.business.postcode]);
  const jobAddress = joinAddress([quote.job.addressLine1, quote.job.suburb, quote.job.state, quote.job.postcode]);

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-5 sm:px-6 sm:py-10">
      <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-white shadow-sm">
        <header className="border-b border-slate-200 px-5 py-6 sm:px-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-950">{quote.business.displayName}</h1>
              {quote.business.legalName && quote.business.legalName !== quote.business.displayName ? <div className="mt-1 text-sm text-slate-500">{quote.business.legalName}</div> : null}
              {quote.business.abn ? <div className="text-xs text-slate-500">ABN {quote.business.abn}</div> : null}
              {businessAddress ? <div className="mt-2 text-xs leading-5 text-slate-500">{businessAddress}</div> : null}
            </div>
            <div className="sm:text-right">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Quote</div>
              <div className="mt-1 text-xl font-bold text-slate-950">{quoteLabel(quote.quote.quoteNumber)}</div>
              <div className="mt-1 text-xs text-slate-500">Version {quote.quote.versionNumber}</div>
            </div>
          </div>
        </header>

        <div className="space-y-7 px-5 py-6 sm:px-8 sm:py-8">
          <div className="grid gap-5 text-sm sm:grid-cols-2">
            <section>
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Prepared for</div>
              <div className="mt-1 font-semibold text-slate-900">{quote.customer.displayName}</div>
            </section>
            <section>
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Job</div>
              <div className="mt-1 font-semibold text-slate-900">{quote.job.label}</div>
              {jobAddress ? <div className="mt-1 text-slate-500">{jobAddress}</div> : null}
            </section>
          </div>

          <section>
            <h2 className="text-sm font-semibold text-slate-900">Scope of works</h2>
            <div className="mt-2 rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{quote.document.customerMessage}</div>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-slate-900">Quoted works</h2>
            <div className="mt-2 divide-y divide-slate-100 border-y border-slate-200">
              {quote.groups.map((group) => (
                <div key={group.key} className="py-4">
                  <div className="flex items-start gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">{group.title}</div>
                      <div className="mt-1 text-xs leading-5 text-slate-500">{group.description}</div>
                    </div>
                    <div className="shrink-0 text-sm font-semibold text-slate-900">{formatCents(group.totalCentsIncGst)}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="ml-auto max-w-sm space-y-2 text-sm">
            <TotalRow label="Subtotal ex GST" value={formatCents(quote.calculation.subtotalCentsExGst)} />
            <TotalRow label="GST" value={formatCents(quote.calculation.gstCents)} />
            <TotalRow label="Total" value={formatCents(quote.calculation.totalCentsIncGst)} strong />
            {quote.calculation.depositCentsIncGst > 0 ? <TotalRow label="Deposit" value={formatCents(quote.calculation.depositCentsIncGst)} /> : null}
          </section>

          {quote.document.assumptions.length > 0 ? <ListSection title="Assumptions" items={quote.document.assumptions} /> : null}
          {quote.document.exclusions.length > 0 ? <ListSection title="Exclusions" items={quote.document.exclusions} /> : null}

          <section className="border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">
            {quote.document.validUntil ? <div>Valid until {quote.document.validUntil}</div> : null}
            {quote.document.paymentTerms ? <div>{quote.document.paymentTerms}</div> : null}
          </section>

          <a href={pdfUrl} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white" rel="nofollow">
            <FileDown size={18} /> Download PDF quote
          </a>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-600">
            This secure page shows the exact saved quote version sent by {quote.business.displayName}. Customer response actions are added in the next release gate.
          </div>
        </div>

        <footer className="border-t border-slate-200 px-5 py-5 text-xs leading-5 text-slate-500 sm:px-8">
          {[quote.business.contactName, quote.business.contactPhone, quote.business.contactEmail].filter(Boolean).join(" · ")}
        </footer>
      </article>
    </main>
  );
}

function ListSection({ title, items }: { title: string; items: string[] }) {
  return <section><h2 className="text-sm font-semibold text-slate-900">{title}</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">{items.map((item) => <li key={item}>{item}</li>)}</ul></section>;
}

function TotalRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "border-t border-slate-200 pt-2 text-base font-bold text-slate-950" : ""}`}><span className="text-slate-500">{label}</span><span>{value}</span></div>;
}
