-- 20260521002000_agent_usage_limits.sql
-- Persist per-agent limits so the UI can show live agent-wise usage windows and spend.

alter table agents
  add column if not exists limits jsonb not null default '{}'::jsonb;
