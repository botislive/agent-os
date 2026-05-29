-- 20260520000000_init.sql
-- Create Supabase Postgres Database tables for Agentic OS

create extension if not exists pgcrypto;

create table projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  repo_path text,
  github_url text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table agents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text not null,
  provider text not null,
  model_or_tool text not null,
  description text,
  command_template text,
  status text not null default 'idle',
  enabled boolean not null default true,
  success_rate numeric not null default 0,
  usage_today int not null default 0,
  max_runtime_min int not null default 60,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table missions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete cascade,
  title text not null,
  goal text not null,
  priority text not null default 'medium',
  status text not null default 'draft',
  progress int not null default 0,
  estimated_cost numeric not null default 0,
  estimated_time int not null default 0,
  deadline timestamptz,
  final_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,
  title text not null,
  description text,
  status text not null default 'queued',
  progress int not null default 0,
  current_action text,
  estimated_min int not null default 30,
  order_index int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table agent_runs (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references agents(id) on delete cascade,
  task_id uuid references tasks(id) on delete set null,
  command text,
  status text not null default 'queued',
  stdout text,
  stderr text,
  exit_code int,
  duration_ms int,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table logs (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  level text not null default 'info',
  source text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table agent_messages (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  from_agent_id uuid references agents(id) on delete set null,
  to_agent_id uuid references agents(id) on delete set null,
  content text not null,
  type text not null default 'message',
  created_at timestamptz not null default now()
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  title text not null,
  requesting_agent text not null,
  risk_level text not null,
  risk_score int not null default 0,
  status text not null default 'pending',
  affected_project text,
  changed_files jsonb not null default '[]'::jsonb,
  requested_commands jsonb not null default '[]'::jsonb,
  requested_permissions jsonb not null default '{}'::jsonb,
  rationale text,
  suggested_policy text,
  limits jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table artifacts (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  name text not null,
  type text not null,
  path text,
  content text,
  created_at timestamptz not null default now()
);

create table memories (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete cascade,
  mission_id uuid references missions(id) on delete set null,
  title text not null,
  content text not null,
  source text not null,
  scope text not null default 'project',
  tags text[] not null default '{}',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table context_packs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scope text not null,
  project_id uuid references projects(id) on delete cascade,
  mission_id uuid references missions(id) on delete set null,
  items jsonb not null default '[]'::jsonb,
  summary text,
  token_estimate int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table graph_nodes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete cascade,
  label text not null,
  type text not null,
  path text,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  x numeric,
  y numeric,
  created_at timestamptz not null default now()
);

create table graph_edges (
  id uuid primary key default gen_random_uuid(),
  from_id uuid references graph_nodes(id) on delete cascade,
  to_id uuid references graph_nodes(id) on delete cascade,
  label text,
  type text not null
);

create table usage_events (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  provider text not null,
  agent_name text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  request_count int not null default 1,
  estimated_cost numeric not null default 0,
  status text not null default 'success',
  created_at timestamptz not null default now()
);

create table settings (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  value text not null,
  secret boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Creating useful indexes
create index idx_missions_status on missions(status);
create index idx_tasks_mission_id on tasks(mission_id);
create index idx_logs_mission_id on logs(mission_id);
create index idx_agent_messages_mission_id on agent_messages(mission_id);
create index idx_approvals_status on approvals(status);
create index idx_memories_project_id on memories(project_id);
create index idx_graph_nodes_project_id on graph_nodes(project_id);
create index idx_usage_events_created_at on usage_events(created_at);
