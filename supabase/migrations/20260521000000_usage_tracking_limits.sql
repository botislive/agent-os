-- 20260521000000_usage_tracking_limits.sql
-- Track usage by project and agent, and give projects a persisted budget envelope.

alter table projects
  add column if not exists limits jsonb not null default '{}'::jsonb;

alter table usage_events
  add column if not exists project_id uuid references projects(id) on delete cascade,
  add column if not exists agent_id uuid references agents(id) on delete set null;

update usage_events ue
set project_id = m.project_id
from missions m
where ue.project_id is null
  and ue.mission_id = m.id
  and m.project_id is not null;

update usage_events ue
set agent_id = a.id
from agents a
where ue.agent_id is null
  and ue.agent_name = a.name;

create index if not exists idx_usage_events_project_id on usage_events(project_id);
create index if not exists idx_usage_events_agent_id on usage_events(agent_id);
