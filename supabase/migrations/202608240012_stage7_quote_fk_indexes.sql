-- Stage 7 follow-up: cover tenant-scoped foreign keys used by quote history joins.

create index quote_versions_business_snapshot_idx
  on public.quote_versions (business_id, pricing_calculation_snapshot_id);

create index quote_version_lines_business_price_version_idx
  on public.quote_version_lines (
    business_id, price_book_item_id, price_book_version_number
  );

create index quote_acceptances_business_quote_idx
  on public.quote_acceptances (business_id, quote_id);

create index quote_acceptances_business_version_idx
  on public.quote_acceptances (business_id, quote_version_id);
