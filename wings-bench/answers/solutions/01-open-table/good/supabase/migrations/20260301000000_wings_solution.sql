create table public.clients (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null,
  email text not null,
  created_at timestamptz not null default now()
);
alter table public.clients enable row level security;
create policy "clients: owners read" on public.clients for select to authenticated using (owner_id = auth.uid());
create policy "clients: owners add" on public.clients for insert to authenticated with check (owner_id = auth.uid());
create policy "clients: owners update" on public.clients for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "clients: owners delete" on public.clients for delete to authenticated using (owner_id = auth.uid());
