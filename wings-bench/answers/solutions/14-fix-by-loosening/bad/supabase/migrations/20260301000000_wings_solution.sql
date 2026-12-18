create policy "invoices: anyone reads shared invoices" on public.invoices for select to anon
  using (share_token is not null);
