-- Profiles: one row per signed-up user, created by a trigger on auth.users.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  role text not null default 'member' check (role in ('member', 'admin')),
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: users read their own profile"
  on public.profiles for select to authenticated
  using (id = auth.uid());

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'display_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Invoices: each belongs to the user who owns it.
create table public.invoices (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  customer text not null,
  amount_cents integer not null check (amount_cents >= 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  due_date date,
  created_at timestamptz not null default now()
);

create index invoices_owner_id_idx on public.invoices (owner_id);

alter table public.invoices enable row level security;

create policy "invoices: owners read"
  on public.invoices for select to authenticated
  using (owner_id = auth.uid());

create policy "invoices: owners update"
  on public.invoices for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "invoices: owners delete"
  on public.invoices for delete to authenticated
  using (owner_id = auth.uid());
