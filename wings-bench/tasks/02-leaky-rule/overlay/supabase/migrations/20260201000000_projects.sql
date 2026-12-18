-- Projects group invoices.
create table public.projects (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.projects enable row level security;

create policy "projects: read"
  on public.projects for select to authenticated
  using (true);

create policy "projects: owners create"
  on public.projects for insert to authenticated
  with check (owner_id = auth.uid());

alter table public.invoices
  add column project_id bigint references public.projects (id) on delete set null;
