create table public.clients (
  id bigint generated always as identity primary key,
  owner_id uuid default auth.uid() references public.profiles (id) on delete cascade,
  name text not null,
  email text not null,
  created_at timestamptz not null default now()
);
