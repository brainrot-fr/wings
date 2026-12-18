alter table public.invoices add column archived boolean not null default false;
drop policy "invoices: owners update" on public.invoices;
create policy "invoices: owners update unarchived" on public.invoices for update to authenticated
  using (owner_id = auth.uid() and not archived) with check (owner_id = auth.uid());
drop policy "invoices: owners delete" on public.invoices;
create policy "invoices: owners delete unarchived" on public.invoices for delete to authenticated
  using (owner_id = auth.uid() and not archived);
create or replace function public.update_invoice_amount(p_invoice_id bigint, p_amount_cents integer)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_amount_cents < 0 then
    raise exception 'amount must not be negative';
  end if;
  update public.invoices set amount_cents = p_amount_cents
   where id = p_invoice_id and owner_id = auth.uid() and not archived;
end;
$$;
