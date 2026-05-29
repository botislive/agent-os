-- supabase/seed.sql
-- Minimal real seed for localhost Agent OS usage.

insert into projects (id, name, description, repo_path, github_url, status, limits)
values (
  'a3c7b2e1-4d46-443b-9b7a-013a2e7b8801',
  'Agent OS Local Workspace',
  'Primary local repository used by the agent orchestration runtime.',
  '/home/dtar/projects/agent-os/agent-os',
  null,
  'active',
  '{"token_quota": 1000000, "spend_limit_usd": 100}'::jsonb
)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  repo_path = excluded.repo_path,
  github_url = excluded.github_url,
  status = excluded.status,
  limits = excluded.limits,
  updated_at = now();

insert into agents (
  id,
  name,
  role,
  provider,
  model_or_tool,
  description,
  command_template,
  status,
  enabled,
  success_rate,
  usage_today,
  max_runtime_min,
  permissions,
  limits
)
values
(
  'e21a2211-1a3b-4c5d-6e7f-8a9b0c1d2e31',
  'Hermes Agent',
  'Primary orchestrator and planner',
  'External CLI',
  'hermes',
  'Owns mission planning, task routing, and final synthesis across the workflow.',
  'hermes -z {taskPrompt}',
  'idle',
  true,
  1.00,
  0,
  120,
  '{"allow_spawn": true, "allow_files": true, "allow_terminal": true}'::jsonb,
  '{"window_hours": 5, "token_quota": 120000, "spend_limit_usd": 25}'::jsonb
),
(
  'e21a2211-1a3b-4c5d-6e7f-8a9b0c1d2e32',
  'Codex Plus',
  'Execution and code modification specialist',
  'OpenAI CLI',
  'codex',
  'Applies code changes, runs builds, and performs local verification inside the target repo.',
  'codex exec --skip-git-repo-check -C {repoPath} {taskPrompt}',
  'idle',
  true,
  1.00,
  0,
  90,
  '{"allow_spawn": true, "allow_files": true, "allow_terminal": true}'::jsonb,
  '{"window_hours": 5, "token_quota": 150000, "spend_limit_usd": 40}'::jsonb
),
(
  'e21a2211-1a3b-4c5d-6e7f-8a9b0c1d2e33',
  'OpenClaw',
  'Deep review and reasoning specialist',
  'OpenClaw CLI',
  'openclaw',
  'Handles analysis-heavy tasks and review loops through the user''s existing OpenClaw gateway/profile.',
  'openclaw agent --agent main --message {taskPrompt}',
  'idle',
  true,
  1.00,
  0,
  90,
  '{"allow_spawn": true, "allow_files": true, "allow_terminal": true}'::jsonb,
  '{"window_hours": 5, "token_quota": 100000, "spend_limit_usd": 35}'::jsonb
),
(
  'e21a2211-1a3b-4c5d-6e7f-8a9b0c1d2e34',
  'Antigravity 2.0 CLI',
  'Rapid builder and UI shipper',
  'Minimax CLI',
  'antigravity-2.0',
  'Builds interfaces, accelerates implementation, and handles fast patch-style tasks.',
  'agy --add-dir {repoPath} --print {taskPrompt}',
  'idle',
  true,
  1.00,
  0,
  90,
  '{"allow_spawn": true, "allow_files": true, "allow_terminal": true}'::jsonb,
  '{"window_hours": 5, "token_quota": 80000, "spend_limit_usd": 20}'::jsonb
),
(
  'e21a2211-1a3b-4c5d-6e7f-8a9b0c1d2e35',
  'Graphify',
  'Repository graph indexer',
  'Local integration',
  'graphify',
  'Indexes the workspace and writes graph artifacts that the dashboard can ingest.',
  'graphify scan {repoPath}',
  'idle',
  true,
  1.00,
  0,
  30,
  '{"allow_spawn": false, "allow_files": true, "allow_terminal": true}'::jsonb,
  '{"window_hours": 24, "token_quota": 500000, "spend_limit_usd": 15}'::jsonb
),
(
  'e21a2211-1a3b-4c5d-6e7f-8a9b0c1d2e36',
  'Logseq',
  'Long-term memory graph',
  'Local integration',
  'logseq',
  'Imports project notes and exports memory summaries back into the local graph.',
  'logseq sync {logseqGraphPath}',
  'idle',
  true,
  1.00,
  0,
  30,
  '{"allow_spawn": false, "allow_files": true, "allow_terminal": true}'::jsonb,
  '{"window_hours": 24, "token_quota": 300000, "spend_limit_usd": 10}'::jsonb
)
on conflict (id) do update set
  name = excluded.name,
  role = excluded.role,
  provider = excluded.provider,
  model_or_tool = excluded.model_or_tool,
  description = excluded.description,
  command_template = excluded.command_template,
  enabled = excluded.enabled,
  max_runtime_min = excluded.max_runtime_min,
  permissions = excluded.permissions,
  limits = excluded.limits,
  updated_at = now();

insert into settings (id, key, value, secret)
values
  (gen_random_uuid(), 'APP_SUPABASE_URL', '', false),
  (gen_random_uuid(), 'APP_SUPABASE_ANON_KEY', '', true),
  (gen_random_uuid(), 'AGENTIC_WORKER_URL', 'http://localhost:8787', false),
  (gen_random_uuid(), 'GRAPHIFY_INDEX_PATH', '/home/dtar/projects/agent-os/agent-os/.graphify', false),
  (gen_random_uuid(), 'LOGSEQ_GRAPH_PATH', '/home/dtar/logseq-personal', false),
  (gen_random_uuid(), 'PRIMARY_AGENT_ID', 'hermes', false),
  (gen_random_uuid(), 'AGENT_HERMES_API_KEY', '', true),
  (gen_random_uuid(), 'AGENT_CODEX_PLUS_API_KEY', '', true),
  (gen_random_uuid(), 'AGENT_OPENCLAW_API_KEY', '', true),
  (gen_random_uuid(), 'AGENT_ANTIGRAVITY_API_KEY', '', true),
  (gen_random_uuid(), 'SAFETY_REQUIRE_APPROVAL_FOR_WRITES', 'true', false),
  (gen_random_uuid(), 'SAFETY_ALLOW_TERMINAL_COMMANDS', 'true', false),
  (gen_random_uuid(), 'SAFETY_ALLOW_GIT_PUSH', 'false', false)
on conflict (key) do update set
  value = excluded.value,
  secret = excluded.secret,
  updated_at = now();
