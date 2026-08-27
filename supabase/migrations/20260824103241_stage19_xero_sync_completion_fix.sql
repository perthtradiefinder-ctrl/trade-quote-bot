-- Stage 19 forward fix: disambiguate the local customer identifier from the
-- xero_contact_links.customer_id column during idempotent sync completion.

create or replace function public.service_complete_xero_sync(
  p_business_id uuid,p_job_id uuid,p_xero_contact_id uuid,p_xero_invoice_id uuid,p_xero_invoice_number text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare job_record record; connection_record record; target_customer_id uuid;
begin
  select sync.* into job_record from public.xero_sync_jobs sync where sync.business_id=p_business_id and sync.id=p_job_id for update;
  select connection.* into connection_record from public.xero_connections connection where connection.business_id=p_business_id for update;
  if job_record.status<>'running' or connection_record.sync_lease_job_id<>p_job_id or connection_record.sync_lease_until<=pg_catalog.now()
    or p_xero_contact_id is null or p_xero_invoice_id is null or (p_xero_invoice_number is not null and char_length(p_xero_invoice_number)>100) then
    raise exception using errcode='55000',message='Xero sync completion is invalid';
  end if;
  select job.customer_id into target_customer_id from public.quote_versions version
  join public.quotes quote on quote.business_id=version.business_id and quote.id=version.quote_id
  join public.jobs job on job.business_id=quote.business_id and job.id=quote.job_id
  where version.business_id=p_business_id and version.id=job_record.quote_version_id;
  insert into public.xero_contact_links(business_id,customer_id,xero_tenant_id,xero_contact_id)
  values(p_business_id,target_customer_id,connection_record.xero_tenant_id,p_xero_contact_id)
  on conflict(business_id,customer_id) do update set xero_tenant_id=excluded.xero_tenant_id,xero_contact_id=excluded.xero_contact_id;
  insert into public.xero_invoice_links(business_id,quote_version_id,xero_tenant_id,xero_invoice_id,xero_invoice_number,xero_status)
  values(p_business_id,job_record.quote_version_id,connection_record.xero_tenant_id,p_xero_invoice_id,p_xero_invoice_number,'DRAFT')
  on conflict(business_id,quote_version_id) do update set xero_tenant_id=excluded.xero_tenant_id,xero_invoice_id=excluded.xero_invoice_id,
    xero_invoice_number=excluded.xero_invoice_number,xero_status='DRAFT';
  update public.xero_sync_jobs sync set status='succeeded',completed_at=pg_catalog.now(),error_code=null,retry_after=null
  where sync.business_id=p_business_id and sync.id=p_job_id;
  update public.xero_connections connection set sync_lease_job_id=null,sync_lease_until=null,last_error_code=null,last_error_at=null
  where connection.business_id=p_business_id;
  insert into public.business_audit_events(business_id,actor_user_id,action,entity_type,entity_id,event_data)
  values(p_business_id,job_record.created_by_user_id,'xero.draft_invoice.synced','quote_version',job_record.quote_version_id::text,
    pg_catalog.jsonb_build_object('jobId',p_job_id,'xeroContactId',p_xero_contact_id,'xeroInvoiceId',p_xero_invoice_id,'xeroInvoiceNumber',p_xero_invoice_number));
  return pg_catalog.jsonb_build_object('jobId',p_job_id,'status','succeeded','xeroInvoiceId',p_xero_invoice_id,'xeroInvoiceNumber',p_xero_invoice_number);
end; $$;

revoke all on function public.service_complete_xero_sync(uuid,uuid,uuid,uuid,text)
from public,anon,authenticated,service_role;
grant execute on function public.service_complete_xero_sync(uuid,uuid,uuid,uuid,text)
to service_role;