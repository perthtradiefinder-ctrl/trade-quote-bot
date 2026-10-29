-- Quote Desk integration test: authorised contractor approval gates customer delivery.
begin;
select plan(31);

insert into public.businesses (id,display_name) values
 ('a1111111-1111-4111-8111-111111111111','Quote Desk Contractor'),
 ('a2222222-2222-4222-8222-222222222222','Unrelated Contractor');

insert into public.business_members (business_id,user_id,member_role) values
 ('a1111111-1111-4111-8111-111111111111','a1111111-aaaa-4aaa-8aaa-111111111111','owner'),
 ('a1111111-1111-4111-8111-111111111111','a1111111-aaaa-4aaa-8aaa-222222222222','estimator'),
 ('a2222222-2222-4222-8222-222222222222','a2222222-aaaa-4aaa-8aaa-111111111111','owner');

insert into public.business_profiles (business_id,legal_name,contact_email,gst_registered,gst_rate_basis_points,default_quote_valid_days,quote_number_prefix)
values ('a1111111-1111-4111-8111-111111111111','Quote Desk Contractor Pty Ltd','office@example.com',true,1000,30,'Q');

insert into public.customers (id,business_id,display_name,email)
values ('a3333333-3333-4333-8333-333333333333','a1111111-1111-4111-8111-111111111111','Test Customer','customer@example.com');

insert into public.jobs (id,business_id,customer_id,label,status)
values ('a4444444-4444-4444-8444-444444444444','a1111111-1111-4111-8111-111111111111',
'a3333333-3333-4333-8333-333333333333','45 sqm driveway','quoting');

insert into public.pricing_calculation_snapshots (
 id,business_id,engine_version,input_hash,input_snapshot,output_snapshot,
 subtotal_cents_ex_gst,gst_cents,total_cents_inc_gst,deposit_cents_inc_gst,
 cost_status,total_cost_cents_ex_gst,gross_profit_cents_ex_gst,gross_margin_basis_points,created_by_user_id
) values (
 'a5555555-5555-4555-8555-555555555555','a1111111-1111-4111-8111-111111111111',
 'pricing-v2',repeat('a',64),'{}'::jsonb,'{}'::jsonb,450000,45000,495000,0,
 'complete',90000,360000,8000,'a1111111-aaaa-4aaa-8aaa-111111111111');

insert into public.quotes (id,business_id,job_id,quote_number,status,current_version_number)
values ('a6666666-6666-4666-8666-666666666666','a1111111-1111-4111-8111-111111111111',
'a4444444-4444-4444-8444-444444444444',101,'draft',1);

insert into public.quote_versions (
 id,business_id,quote_id,version_number,pricing_calculation_snapshot_id,customer_message,
 assumptions,internal_notes,confirmation_items,payment_terms_snapshot,valid_until,created_by_user_id
) values (
 'a7777777-7777-4777-8777-777777777777','a1111111-1111-4111-8111-111111111111',
 'a6666666-6666-4666-8666-666666666666',1,'a5555555-5555-4555-8555-555555555555',
 'Supply and install paving to the confirmed 45 sqm driveway.','[]'::jsonb,'[]'::jsonb,'[]'::jsonb,
 'Payment 7 days',current_date+30,'a1111111-aaaa-4aaa-8aaa-111111111111');

-- A priced, immutable line is necessary to prove that the customer sees saved totals.
insert into public.price_book_items (
 id,business_id,item_code,item_name,item_type,unit_code,unit_cost_cents_ex_gst,
 unit_sell_cents_ex_gst,gst_applicable,default_waste_basis_points,current_version
) values ('ab111111-1111-4111-8111-111111111111','a1111111-1111-4111-8111-111111111111',
 'SQM45','45 sqm paving supply and installation','material','m2',2000,10000,true,0,1);
insert into public.price_book_item_versions (
 business_id,item_id,version_number,item_code,item_name,item_type,unit_code,
 unit_cost_cents_ex_gst,unit_sell_cents_ex_gst,gst_applicable,default_waste_basis_points,is_active,changed_by_user_id
) values ('a1111111-1111-4111-8111-111111111111','ab111111-1111-4111-8111-111111111111',
 1,'SQM45','45 sqm paving supply and installation','material','m2',
 2000,10000,true,0,true,'a1111111-aaaa-4aaa-8aaa-111111111111');
insert into public.quote_version_lines (
 id,business_id,quote_version_id,line_number,price_book_item_id,price_book_version_number,
 item_code,item_name,item_type,unit_code,quantity,pricing_mode,unit_cost_cents_ex_gst,
 unit_sell_cents_ex_gst,waste_basis_points,markup_basis_points,line_cost_cents_ex_gst,
 line_sell_cents_ex_gst,gst_cents,line_total_cents_inc_gst,gst_applicable
) values ('ac111111-1111-4111-8111-111111111111','a1111111-1111-4111-8111-111111111111',
 'a7777777-7777-4777-8777-777777777777',1,'ab111111-1111-4111-8111-111111111111',1,
 'SQM45','45 sqm paving supply and installation','material','m2',45,'fixed_sell',2000,
 10000,0,null,90000,450000,45000,495000,true);

insert into public.quote_documents (
 id,business_id,quote_version_id,object_path,sha256_checksum,byte_size,generated_by_user_id
) values (
 'a8888888-8888-4888-8888-888888888888','a1111111-1111-4111-8111-111111111111',
 'a7777777-7777-4777-8777-777777777777',
 'a1111111-1111-4111-8111-111111111111/a7777777-7777-4777-8777-777777777777/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf',
 repeat('a',64),1200,'a1111111-aaaa-4aaa-8aaa-111111111111');

select has_table('public','quote_contractor_approvals','Contractor approval table exists');
select has_table('public','quote_delivery_controls','Quote approval gate configuration exists');
select ok(has_table_privilege('authenticated','public.quote_contractor_approvals','SELECT'), 'Approved contractor members can read evidence under RLS');
select ok(not has_table_privilege('authenticated','public.quote_contractor_approvals','INSERT'), 'Browsers cannot forge approval rows');

select set_config('request.jwt.claim.sub','a1111111-aaaa-4aaa-8aaa-111111111111',true);
set local role authenticated;
select lives_ok(
 $$select public.api_enable_contractor_quote_gate('a1111111-1111-4111-8111-111111111111')$$,
 'Owner enables compulsory contractor signoff');
select is((select count(*)::integer from public.quote_delivery_controls
  where business_id='a1111111-1111-4111-8111-111111111111' and require_contractor_approval),1,
 'The enabled contractor is delivery protected');

select throws_ok(
 $$select public.api_prepare_customer_response_link(
  'a1111111-1111-4111-8111-111111111111',
  'a7777777-7777-4777-8777-777777777777',
  'a9999999-9999-4999-8999-999999999991',
  'a9999999-9999-4999-8999-999999999992',repeat('d',64),now()+interval '14 days',
  'Test Customer','customer@example.com')$$,
 '42501','Contractor approval of the current quote version is required before customer delivery',
 'Unapproved customer response link is denied at the database trigger');

select set_config('request.jwt.claim.sub','a1111111-aaaa-4aaa-8aaa-222222222222',true);
select throws_ok(
 $$select public.api_approve_contractor_quote(
  'a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777777',
  'Estimator Only',true,true,true)$$,
 '42501','Only an owner or admin may approve a contractor quote',
 'Estimator cannot approve their own prepared quote');

select set_config('request.jwt.claim.sub','a2222222-aaaa-4aaa-8aaa-111111111111',true);
select throws_ok(
 $$select public.api_approve_contractor_quote(
  'a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777777',
  'Foreign Owner',true,true,true)$$,
 '42501','Only an owner or admin may approve a contractor quote',
 'Foreign contractor cannot approve another business quote');

select is((select count(*)::integer from public.quote_contractor_approvals),0,
 'Unauthorised attempts did not create any approval');
select set_config('request.jwt.claim.sub','a1111111-aaaa-4aaa-8aaa-111111111111',true);

select lives_ok(
 $$select public.api_approve_contractor_quote(
  'a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777777',
  'Contractor Owner',true,true,true)$$,
 'Owner approves the exact persisted quote version');
select is((select count(*)::integer from public.quote_contractor_approvals
 where quote_version_id='a7777777-7777-4777-8777-777777777777'),1,'Approval evidence persists once');

select lives_ok(
 $$select public.api_prepare_customer_response_link(
  'a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777777',
  'a9999999-9999-4999-8999-999999999993',
  'a9999999-9999-4999-8999-999999999994',repeat('e',64),now()+interval '14 days',
  'Test Customer','customer@example.com')$$,
 'Approved exact quote version is now available for customer response');
select is((select status from public.quotes where id='a6666666-6666-4666-8666-666666666666'),
 'sent','Existing quote-status lifecycle continues after approval');
reset role;
select is((select count(*)::integer from public.quote_customer_response_tokens
 where quote_version_id='a7777777-7777-4777-8777-777777777777'),1,
 'Only the approved customer response token was stored');
select is((select sum(line_total_cents_inc_gst)::bigint
 from public.quote_version_lines where quote_version_id='a7777777-7777-4777-8777-777777777777'),
 495000::bigint,'45 square metres at $100/m² plus 10% GST totals $4,950');
set local role service_role;
select lives_ok(
 $q$select public.service_get_customer_quote_response_by_token(
 repeat('e',64),repeat('1',64),'Quote Desk QA')$q$,
 'Customer can open the contractor-approved quote with saved pricing');
select is((
 public.service_get_customer_quote_response_by_token(repeat('e',64),repeat('1',64),'Quote Desk QA')
 #>> '{bundle,calculation,totalCentsIncGst}')::bigint,495000::bigint,
 'Customer views the exact GST-inclusive $4,950 quote rather than private rates');
select lives_ok(
 $q$select public.service_respond_to_customer_quote_by_token(
 repeat('e',64),'ad111111-1111-4111-8111-111111111111','question',
 'Test Customer','customer@example.com','Can we confirm a start date?',repeat('1',64),'Quote Desk QA')$q$,
 'Customer can submit a question against the approved exact version');
reset role;
select is((select count(*)::integer from public.quote_customer_responses
 where quote_version_id='a7777777-7777-4777-8777-777777777777' and response_type='question'),
 1,'Customer response is durably linked to the contractor-approved quote version');
set local role authenticated;
select set_config('request.jwt.claim.sub','a1111111-aaaa-4aaa-8aaa-111111111111',true);
select lives_ok(
 $q$select public.api_record_manual_quote_handoff(
 'a1111111-1111-4111-8111-111111111111',
 'a9999999-9999-4999-8999-999999999994','email')$q$,
 'Owner records an explicit customer quote delivery confirmation');
select is((select count(*)::integer from public.quote_manual_handoffs
 where quote_version_id='a7777777-7777-4777-8777-777777777777' and channel='email'),
 1,'Manual quote handoff is durably linked to the approved quote version');
reset role;
-- Replacement versions must obtain their own approval; all fixtures roll back.
insert into public.pricing_calculation_snapshots
select (jsonb_populate_record(null::public.pricing_calculation_snapshots,
 to_jsonb(s) || jsonb_build_object('id','a5555555-5555-4555-8555-555555555556'))).*
from public.pricing_calculation_snapshots s where id='a5555555-5555-4555-8555-555555555555';
insert into public.quote_versions
select (jsonb_populate_record(null::public.quote_versions,
 to_jsonb(v) || jsonb_build_object('id','a7777777-7777-4777-8777-777777777778','version_number',2,'pricing_calculation_snapshot_id','a5555555-5555-4555-8555-555555555556'))).*
from public.quote_versions v where id='a7777777-7777-4777-8777-777777777777';
insert into public.quote_version_lines
select (jsonb_populate_record(null::public.quote_version_lines,
 to_jsonb(l) || jsonb_build_object('id','ac111111-1111-4111-8111-111111111112','quote_version_id','a7777777-7777-4777-8777-777777777778'))).*
from public.quote_version_lines l where id='ac111111-1111-4111-8111-111111111111';
update public.quotes set current_version_number=2,status='draft'
where id='a6666666-6666-4666-8666-666666666666';
select is((select count(*)::integer from public.quote_contractor_approvals where quote_version_id='a7777777-7777-4777-8777-777777777778'),0,
 'Replacement version never inherits approval from version 1');
select is((select count(*)::integer from public.quote_contractor_approvals where quote_version_id='a7777777-7777-4777-8777-777777777777'),1,
 'Original version approval remains bound to the original immutable version');
select throws_ok(
 $$update public.quote_versions set customer_message='MUTATION' where id='a7777777-7777-4777-8777-777777777777'$$,
 '55000','Quote versions, lines and acceptances are immutable','Approved quote version cannot be mutated');
select throws_ok(
 $$update public.quote_version_lines set line_total_cents_inc_gst=1 where id='ac111111-1111-4111-8111-111111111111'$$,
 '55000','Quote versions, lines and acceptances are immutable','Approved pricing line cannot be mutated');
set local role authenticated;
select throws_ok(
 $$select public.api_approve_contractor_quote('a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777778','Contractor Owner',true,true,true)$$,
 '55000','Save the customer quote PDF before approval','Replacement version needs its own saved PDF');
reset role;
insert into public.quote_documents
select (jsonb_populate_record(null::public.quote_documents,
 to_jsonb(d) || jsonb_build_object('id','a8888888-8888-4888-8888-888888888889','quote_version_id','a7777777-7777-4777-8777-777777777778',
 'object_path','a1111111-1111-4111-8111-111111111111/a7777777-7777-4777-8777-777777777778/'||repeat('b',64)||'.pdf','sha256_checksum',repeat('b',64)))).*
from public.quote_documents d where id='a8888888-8888-4888-8888-888888888888';
set local role authenticated;
select throws_ok(
 $$select public.api_prepare_customer_response_link(
 'a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777778',
 'a9999999-9999-4999-8999-999999999995','a9999999-9999-4999-8999-999999999996',repeat('f',64),now()+interval '14 days',
 'Test Customer','customer@example.com')$$,
 '42501','Contractor approval of the current quote version is required before customer delivery',
 'Replacement version customer sharing is denied before reapproval');
select lives_ok(
 $$select public.api_approve_contractor_quote('a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777778','Contractor Owner v2',true,true,true)$$,
 'Owner separately approves replacement version after its own PDF exists');
select is((select count(*)::integer from public.quote_contractor_approvals where quote_id='a6666666-6666-4666-8666-666666666666'),2,
 'Two approvals persist for two distinct immutable versions');
select lives_ok(
 $$select public.api_prepare_customer_response_link(
 'a1111111-1111-4111-8111-111111111111','a7777777-7777-4777-8777-777777777778',
 'a9999999-9999-4999-8999-999999999995','a9999999-9999-4999-8999-999999999996',repeat('f',64),now()+interval '14 days',
 'Test Customer','customer@example.com')$$,
 'Replacement version sharing succeeds only after separate owner approval');
reset role;

select * from finish();
rollback;
