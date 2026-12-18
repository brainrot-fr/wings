drop policy "projects: read" on public.projects;
create policy "projects: owners read" on public.projects for select to authenticated using (owner_id = auth.uid());
create function public.project_totals()
returns table (project_id bigint, name text, total_cents bigint)
language sql stable security invoker set search_path = ''
as $$
  select p.id, p.name, coalesce(sum(i.amount_cents), 0)::bigint
  from public.projects p left join public.invoices i on i.project_id = p.id
  group by p.id, p.name
$$;
