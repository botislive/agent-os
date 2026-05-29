import { assertSupabaseConfigured, supabase } from './client'
import { toSupabaseError } from './errors'
import type {
  Project,
  Agent,
  Mission,
  Task,
  Log,
  AgentMessage,
  Approval,
  Artifact,
  Memory,
  GraphNode,
  GraphEdge,
  UsageEvent,
  Setting
} from 'shared'

export async function getProjects(): Promise<Project[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw toSupabaseError(error, 'Failed to load workspaces.')
  return data || []
}

export async function getAgents(): Promise<Agent[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('agents')
    .select('*')
    .order('name', { ascending: true })
  if (error) throw toSupabaseError(error, 'Failed to load agents.')
  return data || []
}

export async function getMissions(projectId?: string): Promise<Mission[]> {
  assertSupabaseConfigured()
  let query = supabase.from('missions').select('*')
  if (projectId) {
    query = query.eq('project_id', projectId)
  }
  const { data, error } = await query.order('created_at', { ascending: false })
  if (error) throw toSupabaseError(error, 'Failed to load missions.')
  return data || []
}

export async function getMissionById(missionId: string): Promise<Mission | null> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('missions')
    .select('*')
    .eq('id', missionId)
    .single()
  if (error) return null
  return data
}

export async function getTasksForMission(missionId: string): Promise<Task[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('mission_id', missionId)
    .order('order_index', { ascending: true })
  if (error) throw toSupabaseError(error, 'Failed to load mission tasks.')
  return data || []
}

export async function getLogs(missionId?: string): Promise<Log[]> {
  assertSupabaseConfigured()
  let query = supabase.from('logs').select('*')
  if (missionId) {
    query = query.eq('mission_id', missionId)
  }
  const { data, error } = await query.order('created_at', { ascending: true })
  if (error) throw toSupabaseError(error, 'Failed to load logs.')
  return data || []
}

export async function getAgentMessages(missionId?: string): Promise<AgentMessage[]> {
  assertSupabaseConfigured()
  let query = supabase.from('agent_messages').select('*')
  if (missionId) {
    query = query.eq('mission_id', missionId)
  }
  const { data, error } = await query.order('created_at', { ascending: true })
  if (error) throw toSupabaseError(error, 'Failed to load agent messages.')
  return data || []
}

export async function getApprovals(): Promise<Approval[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('approvals')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw toSupabaseError(error, 'Failed to load approvals.')
  return data || []
}

export async function getMemories(projectId?: string): Promise<Memory[]> {
  assertSupabaseConfigured()
  let query = supabase.from('memories').select('*')
  if (projectId) {
    query = query.eq('project_id', projectId)
  }
  const { data, error } = await query.order('pinned', { ascending: false }).order('created_at', { ascending: false })
  if (error) throw toSupabaseError(error, 'Failed to load memories.')
  return data || []
}

export async function getGraph(projectId?: string): Promise<{ nodes: GraphNode[]; edges: GraphEdge[] }> {
  assertSupabaseConfigured()
  let nodesQuery = supabase.from('graph_nodes').select('*')
  if (projectId) {
    nodesQuery = nodesQuery.eq('project_id', projectId)
  }
  const { data: nodes, error: nodeErr } = await nodesQuery
  if (nodeErr) throw toSupabaseError(nodeErr, 'Failed to load graph nodes.')

  const { data: edges, error: edgeErr } = await supabase.from('graph_edges').select('*')
  if (edgeErr) throw toSupabaseError(edgeErr, 'Failed to load graph edges.')

  // Keep edges that connect nodes we loaded
  const nodeIds = new Set((nodes || []).map(n => n.id))
  const filteredEdges = (edges || []).filter(e => nodeIds.has(e.from_id) && nodeIds.has(e.to_id))

  return {
    nodes: nodes || [],
    edges: filteredEdges
  }
}

export async function getUsageAnalytics(): Promise<UsageEvent[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('usage_events')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw toSupabaseError(error, 'Failed to load usage analytics.')
  return data || []
}

export async function getSettings(): Promise<Setting[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('settings')
    .select('*')
    .order('key', { ascending: true })
  if (error) throw toSupabaseError(error, 'Failed to load settings.')
  return data || []
}

export async function getArtifactsForMission(missionId: string): Promise<Artifact[]> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('artifacts')
    .select('*')
    .eq('mission_id', missionId)
  if (error) throw toSupabaseError(error, 'Failed to load mission artifacts.')
  return data || []
}
