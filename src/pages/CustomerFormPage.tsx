import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { listCustomers, upsertCustomer } from "../lib/data";

export function CustomerFormPage() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const { business } = useBusiness();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(Boolean(customerId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business || !customerId) return;
    setLoading(true);
    void listCustomers(business.businessId).then((customers) => {
      const customer = customers.find((item) => item.id === customerId);
      if (!customer) throw new Error("Customer not found");
      setDisplayName(customer.display_name);
      setEmail(customer.email ?? "");
      setPhone(customer.phone ?? "");
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Customer failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId, customerId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!business) return;
    setSaving(true);
    setError(null);
    try {
      await upsertCustomer(business.businessId, {
        id: customerId,
        displayName: displayName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        status: "active",
      });
      navigate("/customers", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Customer could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      <PageHeader title={customerId ? "Edit customer" : "New customer"} description="Job addresses are stored against each job, not the customer record." />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? <LoadingBlock /> : (
        <form onSubmit={submit} className="space-y-4">
          <Card className="space-y-4">
            <Field label="Customer name"><Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={160} required /></Field>
            <Field label="Email"><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></Field>
            <Field label="Phone"><Input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" /></Field>
          </Card>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={saving || displayName.trim().length < 2}>{saving ? "Saving…" : "Save customer"}</Button>
          </div>
        </form>
      )}
    </Page>
  );
}
