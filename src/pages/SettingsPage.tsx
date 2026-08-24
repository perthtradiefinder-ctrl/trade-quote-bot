import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { loadBusinessPricingContext } from "../lib/data";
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

export function SettingsPage() {
  const { business } = useBusiness();
  const canManage = business?.role === "owner" || business?.role === "admin";
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [markup, setMarkup] = useState("30");
  const [deposit, setDeposit] = useState("0");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void loadBusinessPricingContext(business.businessId).then(({ profile: nextProfile, settings }) => {
      setProfile(nextProfile);
      setMarkup(basisPointsToPercent(settings.default_markup_basis_points));
      setDeposit(basisPointsToPercent(settings.material_deposit_basis_points));
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Settings failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!business || !canManage) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const defaultMarkupBasisPoints = percentToBasisPoints(markup);
      const materialDepositBasisPoints = percentToBasisPoints(deposit);
      if (defaultMarkupBasisPoints < 0 || defaultMarkupBasisPoints > 100_000) throw new Error("Markup must be between 0% and 1000%");
      if (materialDepositBasisPoints < 0 || materialDepositBasisPoints > 10_000) throw new Error("Deposit must be between 0% and 100%");
      await savePricingSettings({ businessId: business.businessId, defaultMarkupBasisPoints, materialDepositBasisPoints });
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Settings could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      <PageHeader title="Settings" description="Approved business pricing rules used by the deterministic quote engine." />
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

          <form onSubmit={submit}>
            <Card className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">Pricing defaults</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">These settings are stored as integer basis points. Markup and margin are not interchangeable.</p>
              </div>
              <Field label="Default markup %"><Input inputMode="decimal" value={markup} onChange={(event) => setMarkup(event.target.value)} required disabled={!canManage} /></Field>
              <Field label="Material deposit %"><Input inputMode="decimal" value={deposit} onChange={(event) => setDeposit(event.target.value)} required disabled={!canManage} /></Field>
              {canManage ? <Button type="submit" className="w-full" disabled={saving}>{saving ? "Saving…" : "Save pricing settings"}</Button> : <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">Owner or admin access is required to change pricing settings.</p>}
              {saved ? <p className="text-center text-sm font-medium text-emerald-700">Pricing settings saved.</p> : null}
            </Card>
          </form>
        </div>
      )}
    </Page>
  );
}
