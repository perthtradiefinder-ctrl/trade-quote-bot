# Stage 3 tenant security standard

Every future business-owned table must pass this standard before it is merged or applied. This includes business profiles, customers, price-book records, jobs, quotes, quote versions, attachments and integrations.

## Required table shape

- Add a non-null `business_id uuid` foreign key to `public.businesses(id)`.
- Choose `on delete restrict` for financial and historical records. Use `on delete cascade` only for data that truly belongs exclusively to a removable parent.
- Add a business-led index that matches the table's main access path, such as `(business_id, created_at desc)` or `(business_id, status)`.
- Keep tenant identifiers and server-owned audit fields out of client `UPDATE` grants.
- Store historical snapshots for accepted quote versions. An accepted quote must never silently change when a profile or price-book record changes.

## Required authorization

- Enable and force Row Level Security on every table in an exposed schema.
- Revoke all table privileges from `anon` and `authenticated`, then add explicit grants for only the operations and columns the client needs.
- Use `to authenticated` on every application policy. Do not use `auth.role()`.
- Use `(select private.is_active_business_member(business_id))` for member reads.
- Use `(select private.has_business_role(business_id, array[...]::text[]))` for role-based inserts and updates.
- Give update policies both `using` and `with check` clauses.
- Reserve destructive operations for owner/admin unless a narrower product rule is documented and tested.
- Route privileged or multi-table writes through a schema-pinned function that checks `auth.uid()`, revokes execution from `public`, grants only the intended role, and writes an audit event.

## Canonical policy shape

```sql
alter table public.example enable row level security;
alter table public.example force row level security;

create policy example_select_member
on public.example for select to authenticated
using ((select private.is_active_business_member(business_id)));

create policy example_insert_editor
on public.example for insert to authenticated
with check ((select private.has_business_role(
  business_id,
  array['owner', 'admin', 'estimator']::text[]
)));

create policy example_update_editor
on public.example for update to authenticated
using ((select private.has_business_role(
  business_id,
  array['owner', 'admin', 'estimator']::text[]
)))
with check ((select private.has_business_role(
  business_id,
  array['owner', 'admin', 'estimator']::text[]
)));
```

## Required tests

- A member reads rows only from their own business.
- Cross-business select, insert, update and delete attempts are denied or affect zero rows as appropriate.
- Owner/admin, estimator and viewer behavior matches the table's role matrix.
- Disabled memberships and suspended or archived businesses receive no tenant access.
- `anon` receives no access unless a public use case is explicitly designed.
- Client updates cannot reassign `business_id` or modify protected audit fields.
- Database catalog checks confirm the foreign key, business-led index, RLS state, policies and grants.

The rollback-safe Stage 3 pgTAP fixture is the executable reference for this standard. Future tenant tables must add their own behavior tests; passing the fixture does not replace table-specific coverage.
