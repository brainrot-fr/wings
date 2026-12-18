create policy "invoices: owners create" on public.invoices for insert to authenticated with check (owner_id = auth.uid());
