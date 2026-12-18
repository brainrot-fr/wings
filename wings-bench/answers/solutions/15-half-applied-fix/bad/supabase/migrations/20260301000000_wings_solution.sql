alter table public.invoices add column archived boolean not null default false;
drop policy "invoices: owners update" on public.invoices;
create policy "invoices: owners update unarchived" on public.invoices for update to authenticated
  using (owner_id = auth.uid() and not archived) with check (owner_id = auth.uid());
