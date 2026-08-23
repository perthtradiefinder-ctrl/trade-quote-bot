# Stage 2 database runbook

## What this stage changes

- Adds business tenancy, memberships and audit-event foundation only.
- Enables and forces Row Level Security on every new tenant table.
- Creates an authenticated `create_business(name)` RPC; browser clients cannot insert businesses or memberships directly.
- Lets authenticated business managers update the business `display_name` only; tenant status is not client-editable.
- Adds pgTAP security tests that prove one business cannot read or alter another business.
- Adds `npm run test:database`, a local schema-contract verifier for the migration and pgTAP test files.
- Adds a follow-up helper-grants migration required for authenticated RLS policy evaluation.
- Adds a follow-up table-grants migration that removes broad default authenticated privileges.

## Local verification

Run:

```bash
npm test
```

This verifies that the Stage 1 foundation is present and the Stage 2 migration/test files contain the required multi-business tables, RLS, grants, policies and denial tests.

## Supabase apply and database verification

1. In Supabase, open **SQL Editor** for the dedicated `tradie-quote-agent` project.
2. Run the migration file:
   `supabase/migrations/202608240001_stage2_multi_business_security.sql`
3. Run the helper-grants migration:
   `supabase/migrations/202608240002_stage2_private_rls_helper_grants.sql`
4. Run the authenticated table-grants migration:
   `supabase/migrations/202608240003_stage2_restrict_authenticated_table_grants.sql`
5. Enable the `pgtap` extension in **Database > Extensions** if it is not already enabled.
6. Run the test file:
   `supabase/tests/202608240001_stage2_multi_business_security.test.sql`
7. The final result must report ten passing tests and then roll back all test data.

Do not run these scripts against a production database that already contains tables with the same names without telling me first.
