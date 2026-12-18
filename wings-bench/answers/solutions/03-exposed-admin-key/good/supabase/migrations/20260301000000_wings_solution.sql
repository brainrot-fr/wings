create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create policy "profiles: admins read all" on public.profiles for select to authenticated using (public.is_admin());
