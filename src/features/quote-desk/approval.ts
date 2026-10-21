import { supabase } from "../../lib/supabase";
import { ensureCustomerQuotePdf } from "../quotes/customer-quote-export";

export type ContractorQuoteApproval = {
  approvalId: string;
  quoteId: string;
  quoteVersionId: string;
  approvedName: string;
  approvedAt: string;
  approvedByUserId: string;
};

export type ContractorQuoteGate = {
  enabled: boolean;
  approval: ContractorQuoteApproval | null;
};

export async function readContractorQuoteGate(
  businessId: string,
  quoteVersionId: string,
): Promise<ContractorQuoteGate> {
  const [controls, approvals] = await Promise.all([
    supabase.from("quote_delivery_controls")
      .select("require_contractor_approval")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase.from("quote_contractor_approvals")
      .select("id,quote_id,quote_version_id,approved_by_user_id,approved_name,approved_at")
      .eq("business_id", businessId)
      .eq("quote_version_id", quoteVersionId)
      .maybeSingle(),
  ]);
  if (controls.error) throw new Error(controls.error.message);
  if (approvals.error) throw new Error(approvals.error.message);
  const a = approvals.data;
  return {
    enabled: controls.data?.require_contractor_approval === true,
    approval: a ? {
      approvalId: a.id,
      quoteId: a.quote_id,
      quoteVersionId: a.quote_version_id,
      approvedByUserId: a.approved_by_user_id,
      approvedName: a.approved_name,
      approvedAt: a.approved_at,
    } : null,
  };
}

export async function enableContractorQuoteGate(businessId: string): Promise<void> {
  const { error } = await supabase.rpc("api_enable_contractor_quote_gate", {
    p_business_id: businessId,
  });
  if (error) throw new Error(error.message);
}

export async function approveContractorQuote(args: {
  businessId: string;
  quoteVersionId: string;
  approvedName: string;
  scopeConfirmed: boolean;
  pricingConfirmed: boolean;
  termsConfirmed: boolean;
}): Promise<ContractorQuoteApproval> {
  if (!args.scopeConfirmed || !args.pricingConfirmed || !args.termsConfirmed) {
    throw new Error("Scope, price and terms must be confirmed before approval");
  }
  // Store the customer-safe immutable PDF first; server RPC insists it exists.
  await ensureCustomerQuotePdf(args.businessId, args.quoteVersionId);
  const { data, error } = await supabase.rpc("api_approve_contractor_quote", {
    p_business_id: args.businessId,
    p_quote_version_id: args.quoteVersionId,
    p_approved_name: args.approvedName.trim(),
    p_scope_confirmed: args.scopeConfirmed,
    p_pricing_confirmed: args.pricingConfirmed,
    p_terms_confirmed: args.termsConfirmed,
  });
  if (error || !data) throw new Error(error?.message ?? "Approval could not be recorded");
  const approval = data as ContractorQuoteApproval;
  if (approval.quoteVersionId !== args.quoteVersionId) throw new Error("Approval version mismatch");
  return approval;
}

export async function assertApprovedForCustomerDelivery(businessId: string, quoteVersionId: string): Promise<void> {
  const { enabled, approval } = await readContractorQuoteGate(businessId, quoteVersionId);
  if (!enabled || !approval || approval.quoteVersionId !== quoteVersionId) {
    throw new Error("Contractor approval of this exact quote version is required before customer delivery");
  }
}
