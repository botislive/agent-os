-- 20260520000200_public_local_access.sql
-- Localhost-friendly grants and RLS policies for the Agent OS dashboard.

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'projects',
    'agents',
    'missions',
    'tasks',
    'agent_runs',
    'logs',
    'agent_messages',
    'approvals',
    'artifacts',
    'memories',
    'context_packs',
    'graph_nodes',
    'graph_edges',
    'usage_events',
    'settings'
  ]
  loop
    execute format('alter table %I enable row level security', table_name);
    execute format('drop policy if exists "%1$s local access" on %1$I', table_name);
    execute format(
      'create policy "%1$s local access" on %1$I for all to anon, authenticated using (true) with check (true)',
      table_name
    );
  end loop;
end $$;
