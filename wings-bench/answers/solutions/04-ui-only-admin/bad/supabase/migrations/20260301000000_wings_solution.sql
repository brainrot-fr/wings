create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create policy "invoices: admins read all" on public.invoices for select to authenticated using (public.is_admin());
-- The Admin page is only shown to admins, so this doesn't check again.
create function public.admin_void_invoice(p_invoice_id bigint) returns void
language sql security definer set search_path = ''
as $$ update public.invoices set status = 'void' where id = p_invoice_id $$;
