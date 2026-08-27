-- Require file-backed supplier batches to reference an object that already
-- exists in the private bucket and is owned by the authenticated importer.

create or replace function private.verify_supplier_import_file_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source_kind = 'file' and not exists (
    select 1
    from storage.objects object
    where object.bucket_id = new.bucket_id
      and object.name = new.object_path
      and object.owner_id = new.created_by_user_id::text
  ) then
    raise exception using errcode = '22023', message = 'Private supplier source file is unavailable';
  end if;
  return new;
end;
$$;

revoke all on function private.verify_supplier_import_file_evidence()
  from public, anon, authenticated, service_role;

create trigger supplier_import_file_evidence_before_insert
before insert on public.supplier_import_batches
for each row execute function private.verify_supplier_import_file_evidence();
