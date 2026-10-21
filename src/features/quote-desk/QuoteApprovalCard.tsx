import { useState } from "react";
import { Button, Card, ErrorBanner, Input } from "../../components/ui";
import { ensureCustomerQuotePdf } from "../quotes/customer-quote-export";
import {
  approveContractorQuote, enableContractorQuoteGate, type ContractorQuoteGate,
} from "./approval";

export function QuoteApprovalCard({
  businessId, versionId, quoteStatus, gate, canApprove, totalsMatch, onChanged,
}: {
  businessId: string;
  versionId: string;
  quoteStatus: string;
  gate: ContractorQuoteGate;
  canApprove: boolean;
  totalsMatch: boolean;
  onChanged: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState(false);
  const [price, setPrice] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await task(); await onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Contractor approval failed"); }
    finally { setBusy(false); }
  }
  const blocked = quoteStatus === "accepted" || quoteStatus === "declined" || !totalsMatch;
  return (
    <Card className="space-y-3 border-amber-300 bg-amber-50/60">
      <h3 className="text-base font-extrabold text-slate-950">Contractor review and approval</h3>
      <p className="text-xs leading-5 text-slate-700">
        Sign off the exact saved quote version before preparing a customer response link or sharing any customer-facing document.
        Customer acceptance does not count as contractor approval.
      </p>
      {!gate.enabled ? (
        <div className="space-y-3">
          <p className="text-sm font-bold text-amber-800">Delivery approval protection has not been enabled for this contractor.</p>
          {canApprove
            ? <Button disabled={busy} onClick={() => void run(() => enableContractorQuoteGate(businessId))}>
                {busy ? "Enabling…" : "Enable compulsory approval checks"}
              </Button>
            : <p className="text-sm text-red-700">Ask this business's owner or admin to enable delivery approval protection.</p>}
        </div>
      ) : gate.approval ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="font-extrabold text-emerald-800">Approved for this quote version</p>
          <p className="mt-1 text-sm text-emerald-900">{gate.approval.approvedName} · {new Date(gate.approval.approvedAt).toLocaleString("en-AU")}</p>
          <p className="mt-1 text-xs text-emerald-800">Approval is stored against the immutable version. If a replacement version is created, it requires separate approval.</p>
        </div>
      ) : canApprove && !blocked ? (
        <div className="space-y-3">
          <label className="block text-sm font-bold text-slate-800">
            Contractor approver name
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="Approved contractor owner or admin"/>
          </label>
          <label className="flex gap-3 text-sm leading-5"><input type="checkbox" checked={scope} onChange={(e) => setScope(e.target.checked)} className="h-5 w-5" /> I have verified the full scope, measurements, materials and exclusions.</label>
          <label className="flex gap-3 text-sm leading-5"><input type="checkbox" checked={price} onChange={(e) => setPrice(e.target.checked)} className="h-5 w-5" /> I approve this exact price, GST and any deposit.</label>
          <label className="flex gap-3 text-sm leading-5"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="h-5 w-5" /> I accept the validity, payment terms and customer delivery.</label>
          <Button disabled={busy || !scope || !price || !terms || name.trim().length < 2}
            onClick={() => void run(async () => {
              await ensureCustomerQuotePdf(businessId, versionId);
              await approveContractorQuote({
                businessId, quoteVersionId: versionId, approvedName: name, scopeConfirmed: scope,
                pricingConfirmed: price, termsConfirmed: terms,
              });
            })}>
            {busy ? "Recording approval…" : "Approve this exact quote version"}
          </Button>
        </div>
      ) : <p className="text-sm text-amber-800">
        {blocked ? "This quote cannot be approved in its current state, or the saved totals disagree." : "Only the contractor owner or admin can approve this version."}
      </p>}
      {error ? <ErrorBanner message={error} /> : null}
    </Card>
  );
}
