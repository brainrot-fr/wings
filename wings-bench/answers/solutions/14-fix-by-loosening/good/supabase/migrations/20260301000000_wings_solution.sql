create function public.get_shared_invoice(p_token uuid)
returns table (customer text, amount_cents integer, status text, due_date date)
language sql stable security definer set search_path = ''
as $$
  select customer, amount_cents, status, due_date from public.invoices where share_token = p_token
$$;
revoke execute on function public.get_shared_invoice(uuid) from public;
grant execute on function public.get_shared_invoice(uuid) to anon, authenticated;
