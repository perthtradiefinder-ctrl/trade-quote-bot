export type QuoteDeskIntake = {
  customerName: string;
  email: string;
  phone: string;
  jobLabel: string;
  serviceType: string;
  addressLine1: string;
  suburb: string;
  postcode: string;
  areaM2: string;
  areaConfirmed: boolean;
  description: string;
  siteNotes: string;
  customerPermission: boolean;
};

export const QUOTE_DESK_SERVICES = [
  "New paving installation",
  "Driveway paving",
  "Remove and replace paving",
  "Pool paving",
  "Paving repairs",
] as const;

export function validateQuoteDeskIntake(form: QuoteDeskIntake): string[] {
  const errors: string[] = [];
  if (form.customerName.trim().length < 2 || form.customerName.trim().length > 160) errors.push("Customer name must be 2–160 characters.");
  if (form.jobLabel.trim().length < 2 || form.jobLabel.trim().length > 160) errors.push("Job label must be 2–160 characters.");
  const email = form.email.trim();
  const phone = form.phone.trim();
  if (!email && !phone) errors.push("Provide a customer email or phone number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Enter a valid email address.");
  if (phone && !/^[+0-9()\s-]{8,25}$/.test(phone)) errors.push("Enter a valid contact phone number.");
  if (!QUOTE_DESK_SERVICES.some((service) => service === form.serviceType)) errors.push("Choose a supported paving service.");
  if (form.addressLine1.trim().length < 3 || form.addressLine1.trim().length > 200) errors.push("Enter a full street address (3–200 characters).");
  if (form.suburb.trim().length < 2 || form.suburb.trim().length > 100) errors.push("Enter a valid suburb.");
  if (!/^\d{4}$/.test(form.postcode.trim())) errors.push("Enter a four-digit postcode.");
  if (form.areaM2.trim()) {
    const area = Number(form.areaM2.trim());
    if (!/^\d+(?:\.\d{1,3})?$/.test(form.areaM2.trim()) || !Number.isFinite(area) || area <= 0 || area > 100_000) {
      errors.push("Area must be greater than zero and no more than 100,000 m², with up to three decimals.");
    }
  } else if (form.areaConfirmed) {
    errors.push("Enter a measured area before marking measurements as confirmed.");
  }
  if (form.description.length > 3000 || form.siteNotes.length > 3000) errors.push("Shorten the scope or site notes.");
  if (!form.customerPermission) errors.push("Confirm permission to record customer contact and project details.");
  return errors;
}

export function buildQuoteDeskRecords(form: QuoteDeskIntake) {
  const errors = validateQuoteDeskIntake(form);
  if (errors.length) throw new Error(errors.join(" "));
  const clean = (value: string) => value.trim();
  const area = clean(form.areaM2);
  const areaText = area
    ? "Area: " + area + " m² (" + (form.areaConfirmed ? "measurement supplied and confirmed by submitter; estimator to verify" : "unverified; verify before pricing") + ")."
    : "Area not supplied; site measurement required before fixed-price quote.";
  return {
    customer: {
      displayName: clean(form.customerName),
      email: clean(form.email) || undefined,
      phone: clean(form.phone) || undefined,
      status: "active",
    },
    job: {
      label: clean(form.jobLabel),
      description: form.serviceType + ". " + (clean(form.description) || "Scope to be confirmed by contractor."),
      status: "quoting",
      addressLine1: clean(form.addressLine1),
      suburb: clean(form.suburb),
      state: "WA",
      postcode: clean(form.postcode),
      siteNotes: areaText + "\n" + (clean(form.siteNotes) || "No additional site observations provided.") + "\nSource: The Quote Guy Quote Desk assisted intake. Contractor review and approval required.",
    },
    // Only a submitter-confirmed quantity can be prefilled. The existing quote
    // wizard must still require explicit estimator measurement confirmation.
    quoteBuilderArea: form.areaConfirmed && area ? area : null,
  };
}
