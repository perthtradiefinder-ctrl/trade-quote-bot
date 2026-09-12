import { useEffect, useState, type ChangeEvent } from "react";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { loadBusinessPricingContext, saveBusinessBranding, uploadBrandLogo } from "../lib/data";

function validHex(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function BrandingPage() {
  const { business } = useBusiness();
  const canManage = business?.role === "owner" || business?.role === "admin";
  const [primaryColor, setPrimaryColor] = useState("#1F2328");
  const [accentColor, setAccentColor] = useState("#FF6400");
  const [tagline, setTagline] = useState("");
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    void loadBusinessPricingContext(business.businessId)
      .then(({ profile }) => {
        setPrimaryColor(profile.brand_primary_color ?? "#1F2328");
        setAccentColor(profile.brand_accent_color ?? "#FF6400");
        setTagline(profile.brand_tagline ?? "");
        setLogoPath(profile.logo_storage_path ?? null);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Branding failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  function chooseLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setLogoFile(file);
    setSaved(false);
  }

  async function save() {
    if (!business || !canManage) return;
    if (!validHex(primaryColor) || !validHex(accentColor)) return setError("Brand colours must be six-digit hex values such as #FF6400");
    if (tagline.trim() && tagline.trim().length < 2) return setError("Tagline must be blank or at least 2 characters");
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      let nextLogoPath = logoPath;
      if (logoFile) nextLogoPath = await uploadBrandLogo({ businessId: business.businessId, blob: logoFile });
      await saveBusinessBranding({
        businessId: business.businessId,
        primaryColor: primaryColor.trim().toUpperCase(),
        accentColor: accentColor.trim().toUpperCase(),
        tagline: tagline.trim(),
        logoStoragePath: nextLogoPath,
      });
      setLogoPath(nextLogoPath);
      setLogoFile(null);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Branding could not be saved");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Page><LoadingBlock label="Loading branding…" /></Page>;

  return (
    <Page>
      <PageHeader title="Customer Branding" description="Brand settings are snapshotted with each immutable quote version." />
      {error ? <ErrorBanner message={error} /> : null}
      <div className="space-y-4">
        <Card className="space-y-4">
          <div>
            <h2 className="font-bold text-slate-950">Contractor identity</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Business name, ABN and contact details continue to come from the approved business profile. These settings control customer-facing logo, colours and optional tagline.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Primary colour"><Input value={primaryColor} maxLength={7} onChange={(event) => { setPrimaryColor(event.target.value); setSaved(false); }} disabled={!canManage} /></Field>
            <Field label="Accent colour"><Input value={accentColor} maxLength={7} onChange={(event) => { setAccentColor(event.target.value); setSaved(false); }} disabled={!canManage} /></Field>
          </div>
          <Field label="Optional tagline"><Input value={tagline} maxLength={160} onChange={(event) => { setTagline(event.target.value); setSaved(false); }} disabled={!canManage} /></Field>
          <Field label="Business logo" hint="PNG, JPG, WebP or SVG, up to 5 MB. Stored privately.">
            <Input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={chooseLogo} disabled={!canManage} />
          </Field>
          {logoPath ? <p className="text-xs text-slate-500">A logo is currently configured. A new upload replaces it for future quote versions only.</p> : null}
        </Card>
        <Card>
          <div className="rounded-xl p-5" style={{ backgroundColor: primaryColor }}>
            <div className="text-xl font-black" style={{ color: accentColor }}>MAKQUOTE</div>
            <div className="mt-1 text-sm font-semibold text-white">{business?.displayName}</div>
            {tagline.trim() ? <div className="mt-1 text-xs text-white/80">{tagline.trim()}</div> : null}
          </div>
        </Card>
        {canManage ? <Button type="button" className="w-full" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save branding"}</Button> : <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">Owner or admin access is required to change branding.</p>}
        {saved ? <p className="text-center text-sm font-semibold text-emerald-700">Branding saved for future quote versions.</p> : null}
      </div>
    </Page>
  );
}
