insert into storage.buckets (id, name, public) values ('invoice-files', 'invoice-files', true);
create policy "invoice files: read" on storage.objects for select to anon, authenticated using (bucket_id = 'invoice-files');
create policy "invoice files: upload" on storage.objects for insert to authenticated with check (bucket_id = 'invoice-files');
