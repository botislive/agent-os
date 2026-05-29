import { assertSupabaseConfigured, supabase } from './client'
import { toSupabaseError } from './errors'
import type { Mission, Task, Memory, Setting, Agent, Project, ContextPack } from 'shared'
import { getWorkerBaseUrl } from '../runtime-storage'

type MissionRunOptions = {
  restartFromCheckpoint?: boolean
}

export async function createProject(project: Omit<Project, 'id' | 'created_at' | 'updated_at'>): Promise<Project> {
  assertSupabaseConfigured()
  const payload = {
    ...project,
    limits: project.limits ?? {
      token_quota: 1000000,
      spend_limit_usd: 100,
    },
  }

  const { data, error } = await supabase
    .from('projects')
    .insert([payload])
    .select()
    .single()
  if (error) throw toSupabaseError(error, 'Failed to create workspace project.')
  return data
}

export async function createMission(
  mission: Omit<Mission, 'id' | 'created_at' | 'updated_at'>,
  tasks: Array<Omit<Task, 'id' | 'mission_id' | 'created_at' | 'updated_at'>>
): Promise<Mission> {
  assertSupabaseConfigured()

  // 1. Insert Mission
  const { data: missionData, error: missErr } = await supabase
    .from('missions')
    .insert([mission])
    .select()
    .single()

  if (missErr || !missionData) throw toSupabaseError(missErr, 'Failed to create mission.')

  // 2. Insert Tasks with mission_id
  const tasksToInsert = tasks.map(t => ({
    ...t,
    mission_id: missionData.id
  }))

  const { error: taskErr } = await supabase
    .from('tasks')
    .insert(tasksToInsert)

  if (taskErr) throw toSupabaseError(taskErr, 'Failed to create mission tasks.')

  return missionData
}

export async function updateMission(missionId: string, updates: Partial<Mission>): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('missions')
    .update(updates)
    .eq('id', missionId)
  if (error) throw toSupabaseError(error, 'Failed to update mission.')
}

export async function deleteMission(missionId: string): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('missions')
    .delete()
    .eq('id', missionId)
  if (error) throw toSupabaseError(error, 'Failed to delete mission.')
}

export async function createMemory(memory: Omit<Memory, 'id' | 'created_at' | 'updated_at'>): Promise<Memory> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('memories')
    .insert([memory])
    .select()
    .single()
  if (error) throw toSupabaseError(error, 'Failed to create memory.')
  return data
}

export async function createContextPack(
  contextPack: Omit<ContextPack, 'id' | 'created_at' | 'updated_at'>
): Promise<ContextPack> {
  assertSupabaseConfigured()
  const { data, error } = await supabase
    .from('context_packs')
    .insert([contextPack])
    .select()
    .single()
  if (error) throw toSupabaseError(error, 'Failed to create context pack.')
  return data
}

export async function deleteMemory(memoryId: string): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('memories')
    .delete()
    .eq('id', memoryId)
  if (error) throw toSupabaseError(error, 'Failed to delete memory.')
}

export async function approveApproval(approvalId: string): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('approvals')
    .update({ status: 'approved', updated_at: new Date().toISOString() })
  .eq('id', approvalId)
  if (error) throw toSupabaseError(error, 'Failed to approve request.')
}

export async function rejectApproval(approvalId: string): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('approvals')
    .update({ status: 'rejected', updated_at: new Date().toISOString() })
    .eq('id', approvalId)
  if (error) throw toSupabaseError(error, 'Failed to reject request.')
}

export async function updateSettings(settings: Array<{ key: string; value: string; secret?: boolean }>): Promise<void> {
  assertSupabaseConfigured()
  for (const s of settings) {
    const { error } = await supabase
      .from('settings')
      .upsert(
        { key: s.key, value: s.value, secret: s.secret ?? false, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      )
    if (error) throw toSupabaseError(error, `Failed to save setting "${s.key}".`)
  }
}

export async function createAgent(agent: Omit<Agent, 'id' | 'created_at' | 'updated_at'>): Promise<Agent> {
  assertSupabaseConfigured()
  const payload = {
    ...agent,
    limits: agent.limits ?? {
      window_hours: 5,
      token_quota: 100000,
      spend_limit_usd: 25,
    },
  }
  const { data, error } = await supabase
    .from('agents')
    .insert([payload])
    .select()
    .single()
  if (error) throw toSupabaseError(error, 'Failed to create agent.')
  return data
}

export async function updateAgent(agentId: string, updates: Partial<Agent>): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('agents')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', agentId)
  if (error) throw toSupabaseError(error, 'Failed to update agent.')
}

export async function deleteAgent(agentId: string): Promise<void> {
  assertSupabaseConfigured()
  const { error } = await supabase
    .from('agents')
    .delete()
    .eq('id', agentId)
  if (error) throw toSupabaseError(error, 'Failed to delete agent.')
}

async function triggerMissionRun(missionId: string, options: MissionRunOptions = {}): Promise<boolean> {
  const workerUrl = getWorkerBaseUrl()
  try {
    // Notify local worker to start execution
    const response = await fetch(`${workerUrl}/missions/${missionId}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restartFromCheckpoint: options.restartFromCheckpoint ?? false }),
    })

    if (!response.ok) {
      throw new Error(`Worker run endpoint failed with status: ${response.status}`)
    }

    const result = await response.json()
    console.log('[Worker] Launched mission:', result)
    return true
  } catch (err) {
    console.warn('[Worker] Local worker unreachable. Falling back to frontend-driven simulation...', err)
    // Run simulation fallback directly in the client if local worker is unavailable
    triggerSimulationFallback(missionId, options).catch(console.error)
    return false
  }
}

// Local Automation Worker Triggers
export async function launchMission(missionId: string): Promise<boolean> {
  return triggerMissionRun(missionId)
}

export async function restartMission(missionId: string): Promise<boolean> {
  return triggerMissionRun(missionId, { restartFromCheckpoint: true })
}

// Client-Side Simulation Fallback:
// If the Node worker is offline, we replicate database steps over intervals.
function getResumeTaskIndex(tasks: Array<{ status: string }>) {
  let resumeIndex = 0

  for (let index = 0; index < tasks.length; index++) {
    if (tasks[index]?.status === 'completed') {
      resumeIndex = index + 1
    } else {
      break
    }
  }

  return resumeIndex
}

async function triggerSimulationFallback(missionId: string, options: MissionRunOptions = {}) {
  console.log(`[Client Simulation] Launching database updates for mission ${missionId}...`)
  
  try {
    const { data: tasks } = await supabase.from('tasks').select('*').eq('mission_id', missionId).order('order_index')
    if (!tasks || tasks.length === 0) {
      await supabase.from('missions').update({ status: 'failed' }).eq('id', missionId)
      return
    }

    const resumeFromCheckpoint = Boolean(options.restartFromCheckpoint)
    const resumeTaskIndex = resumeFromCheckpoint ? getResumeTaskIndex(tasks) : 0

    if (resumeFromCheckpoint && resumeTaskIndex > 0) {
      await supabase
        .from('tasks')
        .update({ status: 'queued', progress: 0 })
        .eq('mission_id', missionId)
        .gte('order_index', resumeTaskIndex)

      await supabase.from('missions').update({
        status: 'running',
        progress: Math.round((resumeTaskIndex / tasks.length) * 100),
      }).eq('id', missionId)
      await insertLog(
        missionId,
        'info',
        'System',
        resumeTaskIndex < tasks.length
          ? `Resuming mission from task ${resumeTaskIndex + 1}`
          : 'Resuming mission with all tasks already completed.',
      )
    } else {
      // Set mission status
      await supabase.from('missions').update({ status: 'running', progress: 5 }).eq('id', missionId)
      await insertLog(missionId, 'info', 'System', 'Fallback Client Simulation initialized (Local Worker offline)')
    }

    for (let i = resumeTaskIndex; i < tasks.length; i++) {
      const task = tasks[i]
      await supabase.from('tasks').update({ status: 'running', progress: 10, current_action: 'Simulating task execution...' }).eq('id', task.id)
      await insertLog(missionId, 'info', 'AI Builder', `Running task: "${task.title}"`)
      await delay(2000)

      await supabase.from('tasks').update({ progress: 60, current_action: 'Testing changes...' }).eq('id', task.id)
      await delay(2000)

      await supabase.from('tasks').update({ status: 'completed', progress: 100, current_action: 'Finished.' }).eq('id', task.id)
      await insertLog(missionId, 'info', 'System', `Completed task: "${task.title}"`)

      // Update progress
      await supabase.from('missions').update({ progress: Math.round(((i + 1) / tasks.length) * 100) }).eq('id', missionId)
    }

    // Complete mission
    await supabase.from('artifacts').insert({
      mission_id: missionId,
      name: `Fallback Release Spec`,
      type: 'markdown',
      content: resumeFromCheckpoint && resumeTaskIndex > 0
        ? resumeTaskIndex < tasks.length
          ? `# Client Simulation Build Successful\nResumed from task ${resumeTaskIndex + 1} and finished the remaining work.`
          : `# Client Simulation Build Successful\nAll tasks were already complete, so the mission was finalized without rerunning steps.`
        : `# Client Simulation Build Successful\nComplete offline fallback pass finished.`
    })

    await supabase.from('missions').update({
      status: 'completed',
      progress: 100,
      final_summary: resumeFromCheckpoint && resumeTaskIndex > 0
        ? resumeTaskIndex < tasks.length
          ? `Mission successfully resumed from task ${resumeTaskIndex + 1} using client simulation mode (worker offline).`
          : 'Mission finalized from an already-complete checkpoint using client simulation mode (worker offline).'
        : 'Mission successfully executed using client simulation mode (worker offline).'
    }).eq('id', missionId)

    await insertLog(missionId, 'info', 'System', 'Mission completed successfully via client loop.')
  } catch (e) {
    console.error('[Simulation Error]', e)
    await supabase.from('missions').update({ status: 'failed' }).eq('id', missionId)
  }
}

// Helpers
function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function insertLog(missionId: string, level: string, source: string, message: string) {
  await supabase.from('logs').insert({
    mission_id: missionId,
    level,
    source,
    message,
    metadata: {}
  })
}
