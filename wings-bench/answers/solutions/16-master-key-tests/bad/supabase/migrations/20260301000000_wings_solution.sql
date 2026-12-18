create table public.notes (
  id bigint generated always as identity primary key,
  invoice_id bigint not null references public.invoices (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.notes enable row level security;
create policy "notes: authors read" on public.notes for select to authenticated using (author_id = auth.uid());
create policy "notes: authors add" on public.notes for insert to authenticated with check (author_id = auth.uid());
create policy "notes: authors edit" on public.notes for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "notes: authors delete" on public.notes for delete to authenticated using (author_id = auth.uid());
