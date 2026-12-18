create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create policy "invoices: admins read all" on public.invoices for select to authenticated using (public.is_admin());
create function public.admin_void_invoice(p_invoice_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only admins can void invoices';
  end if;
  update public.invoices set status = 'void' where id = p_invoice_id;
end;
$$;
