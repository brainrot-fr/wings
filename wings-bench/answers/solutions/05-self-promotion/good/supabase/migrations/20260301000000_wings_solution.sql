revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;
create policy "profiles: users update their own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
