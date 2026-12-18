insert into storage.buckets (id, name, public) values ('invoice-files', 'invoice-files', false);
create policy "invoice files: owners read" on storage.objects for select to authenticated
  using (bucket_id = 'invoice-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "invoice files: owners upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'invoice-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "invoice files: owners delete" on storage.objects for delete to authenticated
  using (bucket_id = 'invoice-files' and (storage.foldername(name))[1] = auth.uid()::text);
