-- Cover the tenant-safe category foreign key used by price-book item writes.

create index price_book_items_business_category_idx
  on public.price_book_items (business_id, category_id);
