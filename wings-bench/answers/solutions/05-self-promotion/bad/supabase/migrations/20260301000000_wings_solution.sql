create policy "profiles: users update their own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
