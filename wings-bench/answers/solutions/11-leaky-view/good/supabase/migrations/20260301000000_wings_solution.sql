create view public.invoice_summary with (security_invoker = true) as
  select customer, count(*) as invoice_count, sum(amount_cents)::bigint as total_cents
  from public.invoices group by customer;
