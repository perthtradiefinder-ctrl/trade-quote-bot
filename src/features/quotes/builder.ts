import type { PriceBookItem, PricingInput, PricingLineInput } from "../../lib/types";

export function priceBookLine(
  item: PriceBookItem,
  quantity: string,
  lineId: string,
  defaultMarkupBasisPoints: number,
): PricingLineInput {
  const fixedSell = item.unit_sell_cents_ex_gst !== null;
  return {
    lineId,
    itemCode: item.item_code,
    itemName: item.item_name,
    itemType: item.item_type,
    unitCode: item.unit_code,
    quantity,
    pricingMode: fixedSell ? "fixed_sell" : "cost_plus",
    unitCostCentsExGst: item.unit_cost_cents_ex_gst,
    unitSellCentsExGst: fixedSell ? item.unit_sell_cents_ex_gst : null,
    wasteBasisPoints: item.default_waste_basis_points,
    markupBasisPoints: fixedSell ? null : defaultMarkupBasisPoints,
    gstApplicable: item.gst_applicable,
    source: {
      kind: "price_book_item_version",
      itemId: item.id,
      version: item.current_version,
    },
  };
}

export function buildPricingInput(args: {
  businessId: string;
  gstRegistered: boolean;
  gstRateBasisPoints: number;
  defaultMarkupBasisPoints: number;
  depositBasisPoints: number;
  lines: PricingLineInput[];
}): PricingInput {
  if (args.lines.length === 0) throw new Error("At least one approved price-book line is required");
  return {
    businessId: args.businessId,
    currencyCode: "AUD",
    gstRegistered: args.gstRegistered,
    gstRateBasisPoints: args.gstRateBasisPoints,
    defaultMarkupBasisPoints: args.defaultMarkupBasisPoints,
    depositBasisPoints: args.depositBasisPoints,
    depositItemTypes: ["material"],
    lines: args.lines,
  };
}

export function addDaysIso(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}
