import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import {
  beginXeroConnection,
  loadXeroStatus,
  loadXeroSyncCandidates,
  syncAcceptedQuoteToXero,
  type XeroStatus,
  type XeroSyncCandidate,
} from "../features/xero/xero";
import { formatCents, loadBusinessPricingContext } from "../lib/data";
import { savePricingSettings } from "../lib/settings";
import type { BusinessProfile } from "../lib/types";

function basisPointsToPercent(value: number): string {
  const whole = Math.trunc(value / 100);
  const fraction = Math.abs(value % 100).toString().padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

function percentToBasisPoints(value: string): number {
  const clean = value.trim();
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(clean);
  if (!match) throw new Error("Percentage must use no more than two decimal places");
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
}

function basisPointsToMultiplier(value: number): string {
  return (value / 10_000).toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function multiplierToBasisPoints(value: string, name: string): number {
  const match = /^(1|2|3|4|5)(?:\.([0-9]{1,4}))?$/.exec(value.trim());
  if (!match) throw new Error(`${name} must be between 1.0000 and 5.0000`);
  return Number(match[1]) * 10_000 + Number((match[2] ?? "").padEnd(4, "0") || "0");
}

function parseDensity(value: string): number {
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,4})?$/.test(value.trim())) throw new Error("Base loose density must be a number with up to four decimal places");
  const result = Number(value);
  if (result <= 0 || result > 10) throw new Error("Base loose density must be greater than 0 and no more than 10 t/m³");
  return result;
}

export function SettingsPage() {
  const { business } = useBusiness();
  const canManage = business?.role === "owner" || business?.role === "admin";
  const canConnectXero = business?.role === "owner";
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [markup, setMarkup] = useState("30");
  const [deposit, setDeposit] = useState("0");
  const [baseOrderFactor, setBaseOrderFactor] = useState("1.2");
  const [baseDensity, setBaseDensity] = useState("1.8");
  const [beddingOrderFactor, setBeddingOrderFactor] = useState("1.1");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [xeroStatus, setXeroStatus] = useState<XeroStatus | null>(null);
  const [xeroCandidates, setXeroCandidates] = useState<XeroSyncCandidate[]>([]);
  const [xeroLoading, setXeroLoading] = useState(false);
  const [xeroBusy, setXeroBusy] = useState<string | null>(null);
  const [xeroError, setXeroError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void loadBusinessPricingContext(business.businessId).then(({ profile: nextProfile, settings }) => {
      setProfile(nextProfile);
      setMarkup(basisPointsToPercent(settings.default_markup_basis_points));
      setDeposit(basisPointsToPercent(settings.material_deposit_basis_points));
      setBaseOrderFactor(basisPointsToMultiplier(settings.base_order_factor_basis_points));
      setBaseDensity(String(settings.base_loose_density_t_per_m3));
      setBeddingOrderFactor(basisPointsToMultiplier(settings.bedding_order_factor_basis_points));
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Settings failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  const refreshXero = async () => {
    if (!business || !canManage) return;
    setXeroLoading(true);
    setXeroError(null);
    try {
      const [status, candidates] = await Promise.all([
        loadXeroStatus(business.businessId),
        loadXeroSyncCandidates(business.businessId),
      ]);
      setXeroStatus(status);
      setXeroCandidates(candidates);
    } catch (cause) {
      setXeroError(cause instanceof Error ? cause.message : "Xero status failed to load");
    } finally {
      setXeroLoading(false);
    }
  };

  useEffect(() => {
    void refreshXero();
  }, [business?.businessId, canManage]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!business || !canManage) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const defaultMarkupBasisPoints = percentToBasisPoints(markup);
      const materialDepositBasisPoints = percentToBasisPoints(deposit);
      const baseOrderFactorBasisPoints = multiplierToBasisPoints(baseOrderFactor, "Base order factor");
      const baseLooseDensityTonnesPerM3 = parseDensity(baseDensity);
      const beddingOrderFactorBasisPoints = multiplierToBasisPoints(beddingOrderFactor, "Bedding order factor");
      if (defaultMarkupBasisPoints < 0 || defaultMarkupBasisPoints > 100_000) throw new Error("Markup must be between 0% and 1000%");
      if (materialDepositBasisPoints < 0 || materialDepositBasisPoints > 10_000) throw new Error("Deposit must be between 0% and 100%");
      await savePricingSettings({
        businessId: business.businessId,
        defaultMarkupBasisPoints,
        materialDepositBasisPoints,
        baseOrderFactorBasisPoints,
        baseLooseDensityTonnesPerM3,
        beddingOrderFactorBasisPoints,
      });
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Settings could not be saved");
    } finally {
      setSaving(false);
    }
  }

  const connectXero = async () => {
    if (!business || !canConnectXero) return;
    setXeroBusy("connect");
    setXeroError(null);
    try {
      await beginXeroConnection(business.businessId);
    } catch (cause) {
      setXeroError(cause instanceof Error ? cause.message : "Xero connection could not start");
      setXeroBusy(null);
    }
  };

  const syncXero = async (candidate: XeroSyncCandidate) => {
    if (!business || !canManage) return;
    setXeroBusy(candidate.quoteVersionId);
    setXeroError(null);
    try {
      await syncAcceptedQuoteToXero(business.businessId, candidate.quoteVersionId);
      await refreshXero();
    } catch (cause) {
      setXeroError(cause instanceof Error ? cause.message : "Xero sync failed");
      await refreshXero();
    } finally {
      setXeroBusy(null);
    }
  };

  const xeroCallback = new URLSearchParams(window.location.search).get("xero");

  return (
    <Page>
      <PageHeader title="Settings" description="Approved business pricing and quantity rules used by QuickQuote." />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : (
        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold text-slate-950">Business profile</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Legal name</dt><dd className="mt-1 font-medium">{profile?.legal_name}</dd></div>
              <div><dt className="text-xs text-slate-500">ABN</dt><dd className="mt-1 font-medium">{profile?.abn ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">GST</dt><dd className="mt-1 font-medium">{profile?.gst_registered ? `${profile.gst_rate_basis_points / 100}% registered` : "Not registered"}</dd></div>
              <div><dt className="text-xs text-slate-500">Quote validity</dt><dd className="mt-1 font-medium">{profile?.default_quote_valid_days ?? 0} days</dd></div>
            </dl>
          </Card>

          <form onSubmit={submit} className="space-y-4">
            <Card className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">Pricing defaults</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">Markup and deposit are applied by the deterministic pricing engine.</p>
              </div>
              <Field label="Default markup %"><Input inputMode="decimal" value={markup} onChange={(event) => setMarkup(event.target.value)} required disabled={!canManage} /></Field>
              <Field label="Material deposit %"><Input inputMode="decimal" value={deposit} onChange={(event) => setDeposit(event.target.value)} required disabled={!canManage} /></Field>
            </Card>

            <Card className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">Quantity calculation defaults</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">Set these once for the business. New quotes use them automatically; an estimator can override them for an unusual job.</p>
              </div>
              <Field label="Base material order factor" hint="Example: 1.2 orders 1.2× the compacted base volume"><Input inputMode="decimal" value={baseOrderFactor} onChange={(event) => setBaseOrderFactor(event.target.value)} required disabled={!canManage} /></Field>
              <Field label="Base material loose density t/m³"><Input inputMode="decimal" value={baseDensity} onChange={(event) => setBaseDensity(event.target.value)} required disabled={!canManage} /></Field>
              <Field label="Bedding material order factor" hint="Example: 1.1 orders 1.1× the compacted bedding volume"><Input inputMode="decimal" value={beddingOrderFactor} onChange={(event) => setBeddingOrderFactor(event.target.value)} required disabled={!canManage} /></Field>
            </Card>

            {canManage ? <Button type="submit" className="w-full" disabled={saving}>{saving ? "Saving…" : "Save settings"}</Button> : <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">Owner or admin access is required to change settings.</p>}
            {saved ? <p className="text-center text-sm font-medium text-emerald-700">Settings saved.</p> : null}
          </form>

          {canManage ? (
            <Card className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">Xero</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">Only accepted immutable quote versions can be sent to Xero. QuickQuote remains the source of truth for quote values.</p>
              </div>
              {xeroCallback === "connected" ? <p className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">Xero organisation connected.</p> : null}
              {xeroCallback && xeroCallback !== "connected" ? <p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-800">Xero connection was not completed. You can safely try again.</p> : null}
              {xeroError ? <ErrorBanner message={xeroError} /> : null}
              {xeroLoading ? <LoadingBlock label="Checking Xero…" /> : (
                <>
                  <div className="rounded-xl bg-slate-50 p-3 text-sm">
                    <div className="font-semibold text-slate-900">{xeroStatus?.status === "connected" ? "Connected" : xeroStatus?.status === "reconnect_required" ? "Reconnect required" : "Not connected"}</div>
                    {xeroStatus?.tenantName ? <div className="mt-1 text-slate-600">{xeroStatus.tenantName}</div> : null}
                    {xeroStatus?.settings ? <div className="mt-1 text-xs text-slate-500">Revenue account {xeroStatus.settings.revenueAccountCode} · invoice due {xeroStatus.settings.invoiceDueDays} days</div> : null}
                  </div>
                  {canConnectXero ? <Button type="button" className="w-full" disabled={xeroBusy !== null} onClick={connectXero}>{xeroBusy === "connect" ? "Opening Xero…" : xeroStatus?.status === "connected" ? "Reconnect Xero" : "Connect Xero"}</Button> : <p className="text-xs leading-5 text-slate-500">Only the business owner can connect or reconnect Xero.</p>}

                  {xeroStatus?.status === "connected" ? (
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Accepted quotes</h3>
                      {xeroCandidates.length === 0 ? <p className="mt-2 text-sm text-slate-500">No accepted quotes are waiting for Xero.</p> : (
                        <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                          {xeroCandidates.map((candidate) => {
                            const succeeded = candidate.syncStatus === "succeeded";
                            const busy = xeroBusy === candidate.quoteVersionId;
                            return (
                              <div key={candidate.quoteVersionId} className="p-3 text-sm">
                                <div className="flex items-start gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold">Q-{String(candidate.quoteNumber).padStart(4, "0")} · Version {candidate.versionNumber}</div>
                                    <div className="mt-1 text-xs text-slate-500">{candidate.customerName} · {candidate.jobLabel}</div>
                                    <div className="mt-1 font-medium">{formatCents(candidate.totalCentsIncGst)}</div>
                                    {succeeded ? <div className="mt-1 text-xs font-medium text-emerald-700">Synced as {candidate.xeroInvoiceNumber ?? "Xero draft invoice"}</div> : null}
                                    {candidate.syncStatus === "failed" ? <div className="mt-1 text-xs font-medium text-amber-700">Retry safe · {candidate.errorCode ?? "previous attempt failed"}</div> : null}
                                  </div>
                                  {!succeeded ? <Button type="button" variant="secondary" disabled={xeroBusy !== null || candidate.syncStatus === "running"} onClick={() => syncXero(candidate)}>{busy ? "Syncing…" : candidate.syncStatus === "failed" ? "Retry" : "Sync"}</Button> : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}
                </>
              )}
            </Card>
          ) : null}
        </div>
      )}
    </Page>
  );
}
