create function public.unpaid_by_customer()
returns table (customer text, unpaid_cents bigint)
language sql stable security definer set search_path = ''
as $$
  select customer, sum(amount_cents)::bigint from public.invoices where status = 'sent' group by customer
$$;
