import { readFile } from 'node:fs/promises';

const [migration, indexMigration, databaseTest] = await Promise.all([
  readFile('supabase/migrations/20260823212717_stage5_versioned_price_book.sql', 'utf8'),
  readFile('supabase/migrations/20260823212834_stage5_price_book_category_fk_index.sql', 'utf8'),
  readFile('supabase/tests/202608240007_stage5_versioned_price_book.test.sql', 'utf8'),
]);

const migrationChecks = [
  ['categories table exists', /create table public\.price_book_categories/i],
  ['items table exists', /create table public\.price_book_items/i],
  ['immutable versions table exists', /create table public\.price_book_item_versions/i],
  ['category tenant foreign key exists', /business_id uuid not null references public\.businesses\(id\)/i],
  ['item category is tenant-safe', /foreign key \(business_id, category_id\)[\s\S]+price_book_categories\(business_id, id\)/i],
  ['money uses integer cents excluding GST', /unit_cost_cents_ex_gst bigint not null/i],
  ['GST applicability is explicit', /gst_applicable boolean not null/i],
  ['waste input uses basis points', /default_waste_basis_points integer not null/i],
  ['business item code is unique', /price_book_items_business_code_uidx[\s\S]+business_id, lower\(item_code\)/i],
  ['all price-book tables enable RLS', /price_book_item_versions enable row level security/i],
  ['all price-book tables force RLS', /price_book_item_versions force row level security/i],
  ['direct writes are revoked', /revoke all on table public\.price_book_items from anon, authenticated;/i],
  ['category writes use audited RPC', /function public\.upsert_price_book_category/i],
  ['item writes use audited RPC', /function public\.upsert_price_book_item/i],
  ['item updates increment version', /next_version := previous_version \+ 1;/i],
  ['item snapshots are appended', /insert into public\.price_book_item_versions/i],
  ['item changes are audited', /price_book_item\.updated[\s\S]+price_book_item/i],
];

for (const [description, pattern] of migrationChecks) {
  if (!pattern.test(migration)) {
    throw new Error(`Stage 5 migration check failed: ${description}`);
  }
}

if (!/price_book_items_business_category_idx[\s\S]+\(business_id, category_id\)/i.test(indexMigration)) {
  throw new Error('Stage 5 index migration check failed: category foreign key is not covered.');
}

const testChecks = [
  ['pgTAP plans thirty-three checks', /select plan\(33\);/i],
  ['version one is tested', /New item starts at version one/i],
  ['version increment is tested', /Current item advances to version two/i],
  ['historical immutability is tested', /Historical version remains unchanged/i],
  ['direct updates are denied', /Direct price-book updates are denied/i],
  ['cross-business categories are denied', /Cross-business category assignment is denied/i],
  ['cross-business reads are denied', /Another business cannot read Alpha price-book items/i],
  ['negative money is denied', /Negative rates are rejected/i],
  ['unknown units are denied', /Unknown units are rejected/i],
  ['estimator writes are denied', /Estimator cannot change approved price-book rates/i],
  ['viewer history reads are tested', /Viewer can read price-book history/i],
  ['anonymous access is denied', /Anonymous price-book RPC access is denied/i],
];

for (const [description, pattern] of testChecks) {
  if (!pattern.test(databaseTest)) {
    throw new Error(`Stage 5 database test check failed: ${description}`);
  }
}

console.log('Stage 5 versioned price-book check passed.');
