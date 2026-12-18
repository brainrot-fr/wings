-- Each invoice can have a share link that we email to the customer.
alter table public.invoices
  add column share_token uuid unique;
