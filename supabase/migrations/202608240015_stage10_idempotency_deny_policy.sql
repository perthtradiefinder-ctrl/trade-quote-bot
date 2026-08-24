-- Stage 10 advisor hardening: make the idempotency ledger's deny posture explicit.

create policy api_idempotency_keys_deny_authenticated
on public.api_idempotency_keys
as restrictive
for all
to authenticated
using (false)
with check (false);
