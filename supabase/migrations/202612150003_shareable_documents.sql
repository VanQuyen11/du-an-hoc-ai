drop policy documents_private_read on storage.objects;

create policy documents_private_read on storage.objects for select to authenticated
using (
  bucket_id = 'documents'
  and (
    (select public.is_admin())
    or exists (
      select 1 from public.documents as document
      where document.storage_path = storage.objects.name
        and document.shareable = true
    )
  )
);
