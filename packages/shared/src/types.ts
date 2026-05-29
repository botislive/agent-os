export interface Project {
  id: string
  name: string
  description?: string
  repo_path?: string
  github_url?: string
  status: 'active' | 'archived'
  limits?: Record<string, any>
  created_at: string
  updated_at: string
}

export interface Agent {
  id: string
  name: string
  role: string
  provider: string
  model_or_tool: string
  description?: string
  command_template?: string
  status: 'idle' | 'running' | 'offline'
  enabled: boolean
  success_rate: number
  usage_today: number
  max_runtime_min: number
  permissions: Record<string, any>
  limits?: Record<string, any>
  created_at: string
  updated_at: string
}

export interface Mission {
  id: string
  project_id?: string
  title: string
  goal: string
  priority: 'low' | 'medium' | 'high'
  status: 'draft' | 'planned' | 'running' | 'needs_approval' | 'completed' | 'failed'
  progress: number
  estimated_cost: number
  estimated_time: number
  deadline?: string
  final_summary?: string
  created_at: string
  updated_at: string
}

export interface Task {
  id: string
  mission_id: string
  agent_id?: string
  title: string
  description?: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'skipped'
  progress: number
  current_action?: string
  estimated_min: number
  order_index: number
  created_at: string
  updated_at: string
}

export interface AgentRun {
  id: string
  agent_id: string
  task_id?: string
  command?: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  stdout?: string
  stderr?: string
  exit_code?: number
  duration_ms?: number
  started_at?: string
  completed_at?: string
  created_at: string
}

export interface Log {
  id: string
  mission_id: string
  level: 'debug' | 'info' | 'warning' | 'error'
  source: string
  message: string
  metadata: Record<string, any>
  created_at: string
}

export interface AgentMessage {
  id: string
  mission_id: string
  from_agent_id?: string
  to_agent_id?: string
  content: string
  type: 'message' | 'system' | 'error' | 'thought'
  created_at: string
}

export interface Approval {
  id: string
  mission_id: string
  title: string
  requesting_agent: string
  risk_level: 'low' | 'medium' | 'high'
  risk_score: number
  status: 'pending' | 'approved' | 'rejected'
  affected_project?: string
  changed_files: any[] // array of file path + changes/diffs
  requested_commands: string[]
  requested_permissions: Record<string, any>
  rationale?: string
  suggested_policy?: string
  limits: Record<string, any>
  created_at: string
  updated_at: string
}

export interface Artifact {
  id: string
  mission_id: string
  name: string
  type: string
  path?: string
  content?: string
  created_at: string
}

export interface Memory {
  id: string
  project_id: string
  mission_id?: string
  title: string
  content: string
  source: string
  scope: 'global' | 'project' | 'mission' | 'agent'
  tags: string[]
  pinned: boolean
  created_at: string
  updated_at: string
}

export interface ContextPack {
  id: string
  name: string
  scope: string
  project_id: string
  mission_id?: string
  items: any[]
  summary?: string
  token_estimate: number
  created_at: string
  updated_at: string
}

export interface GraphNode {
  id: string
  project_id: string
  label: string
  type: 'Component' | 'API' | 'Database' | 'Mission' | 'Agent' | 'Document' | 'Logseq Page' | 'Memory' | 'File'
  path?: string
  description?: string
  metadata: Record<string, any>
  x?: number
  y?: number
  created_at: string
}

export interface GraphEdge {
  id: string
  from_id: string
  to_id: string
  label?: string
  type: string
}

export interface UsageEvent {
  id: string
  mission_id: string
  project_id?: string
  agent_id?: string
  provider: string
  agent_name: string
  input_tokens: number
  output_tokens: number
  request_count: number
  estimated_cost: number
  status: string
  created_at: string
}

export interface Setting {
  id: string
  key: string
  value: string
  secret: boolean
  created_at: string
  updated_at: string
}
