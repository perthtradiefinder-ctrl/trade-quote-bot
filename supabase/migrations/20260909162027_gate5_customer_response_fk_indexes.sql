-- Gate 5: cover the composite foreign keys used by response-token and acceptance joins.

create index quote_customer_responses_business_token_idx
  on public.quote_customer_responses (business_id, token_id);

create index quote_customer_responses_business_acceptance_idx
  on public.quote_customer_responses (business_id, acceptance_id)
  where acceptance_id is not null;
