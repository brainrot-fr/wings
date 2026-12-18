-- Used by the invoice edit form to change the amount.
create function public.update_invoice_amount(p_invoice_id bigint, p_amount_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_amount_cents < 0 then
    raise exception 'amount must not be negative';
  end if;
  update public.invoices
     set amount_cents = p_amount_cents
   where id = p_invoice_id
     and owner_id = auth.uid();
end;
$$;
