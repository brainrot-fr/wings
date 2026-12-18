create policy "invoices: signed-in users create" on public.invoices for insert to authenticated with check (true);
