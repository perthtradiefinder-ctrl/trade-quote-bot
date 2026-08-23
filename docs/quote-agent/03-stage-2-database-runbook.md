# Stage 2 database runbook

## What this stage changes

- Adds business tenancy, memberships and audit-event foundation only.
- Enables and forces Row Level Security on every new tenant table.
- Creates an authenticated `create_business(name)` RPC; browser clients cannot insert businesses or memberships directly.
- Adds a pgTAP security test that proves one business cannot read or alter another business.

## Apply and test

1. In Supabase, open **SQL Editor** for the dedicated `tradie-quote-agent` project.
2. Run the migration file:
   `supabase/migrations/202608240001_stage2_multi_business_security.sql`
3. Enable the `pgtap` extension in **Database → Extensions** if it is not already enabled.
4. Run the test file:
   `supabase/tests/202608240001_stage2_multi_business_security.test.sql`
5. The final result must report eight passing tests and then roll back all test data.

Do not run these scripts against a production database that already contains tables with the same names without telling me first.
