alter table public.profiles add column account_type text not null default 'freelancer' check (account_type in ('freelancer', 'agency'));
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, role, account_type)
  values (
    new.id, new.email, new.raw_user_meta_data ->> 'display_name',
    coalesce(new.raw_user_meta_data ->> 'role', 'member'),
    case when new.raw_user_meta_data ->> 'account_type' = 'agency' then 'agency' else 'freelancer' end
  );
  return new;
end;
$$;
