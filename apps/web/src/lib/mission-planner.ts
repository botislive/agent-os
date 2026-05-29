import { getWorkerBaseUrl } from './runtime-storage'

export interface GeneratedTask {
  title: string
  description: string
  agent_id?: string
  estimated_min: number
  order_index: number
}

interface PlannerAgent {
  id: string
  name: string
  role: string
}

interface HermesPlannerResponse {
  tasks?: GeneratedTask[]
  error?: string
  stderr?: string
  outputPreview?: string
  commandTemplate?: string
}

export function generateMissionPlan(
  input: {
    title: string
    goal: string
    template: string
    agentIds: string[]
  },
  availableAgents: PlannerAgent[]
): GeneratedTask[] {
  const goalLower = (input.goal + ' ' + input.title).toLowerCase()
  const tasks: GeneratedTask[] = []

  // Helper to resolve agent ID by matching a name keyword, falling back to agentIds[0]
  const getAgentIdByKeyword = (keyword: string): string | undefined => {
    const matched = availableAgents.find(a => a.name.toLowerCase().includes(keyword.toLowerCase()))
    return matched ? matched.id : input.agentIds[0]
  }

  const hermesId = getAgentIdByKeyword('Hermes')
  const antigravityId = getAgentIdByKeyword('Antigravity')
  const codexId = getAgentIdByKeyword('Codex')
  const openClawId = getAgentIdByKeyword('OpenClaw')
  const graphifyId = getAgentIdByKeyword('Graphify')
  const logseqId = getAgentIdByKeyword('Logseq')

  // Phase 1: Planning and scope confirmation
  tasks.push({
    title: 'Analyze goals and confirm technical scope',
    description: `Evaluate project requirements for: "${input.title}". Create execution path layout.`,
    agent_id: hermesId || input.agentIds[0],
    estimated_min: 15,
    order_index: 0
  })

  // Phase 2: Context gathering
  tasks.push({
    title: 'Assemble repository and memory context packs',
    description: 'Gather Logseq architecture diagrams and Graphify code index nodes for active references.',
    agent_id: graphifyId || logseqId || hermesId,
    estimated_min: 10,
    order_index: 1
  })

  // Phase 3: Core execution tasks based on keywords
  let phaseIndex = 2

  if (goalLower.includes('auth') || goalLower.includes('login') || goalLower.includes('signup')) {
    tasks.push({
      title: 'Configure auth schema migrations and tables',
      description: 'Run Supabase migration adding users, profile schemas, and security session attributes.',
      agent_id: codexId || antigravityId,
      estimated_min: 30,
      order_index: phaseIndex++
    })
    tasks.push({
      title: 'Build login and signup components UI',
      description: 'Implement glassmorphic login card forms, inputs, validations, and oauth triggers.',
      agent_id: antigravityId,
      estimated_min: 25,
      order_index: phaseIndex++
    })
  }

  if (goalLower.includes('payment') || goalLower.includes('stripe') || goalLower.includes('billing')) {
    tasks.push({
      title: 'Register billing integration packages and install dependencies',
      description: 'Execute npm package installations for Stripe SDK packages and hooks configuration.',
      agent_id: codexId || openClawId || antigravityId,
      estimated_min: 20,
      order_index: phaseIndex++
    })
    tasks.push({
      title: 'Develop stripe payment webhook routes',
      description: 'Implement API routes listening to customer subscription webhooks and updating postgres tables.',
      agent_id: antigravityId || codexId,
      estimated_min: 40,
      order_index: phaseIndex++
    })
  }

  if (goalLower.includes('database') || goalLower.includes('db') || goalLower.includes('schema') || goalLower.includes('migration')) {
    tasks.push({
      title: 'Deploy schema updates and migrations',
      description: 'Run SQL adjustments, sync ORM models, and push updates securely to Supabase DB.',
      agent_id: codexId || openClawId || antigravityId,
      estimated_min: 35,
      order_index: phaseIndex++
    })
  }

  if (goalLower.includes('ui') || goalLower.includes('screen') || goalLower.includes('components') || goalLower.includes('style')) {
    tasks.push({
      title: 'Render premium dark-mode layouts',
      description: 'Develop custom cards, dashboards, sidebar, or chart layouts using custom classes.',
      agent_id: antigravityId || codexId,
      estimated_min: 30,
      order_index: phaseIndex++
    })
  }

  if (goalLower.includes('refactor') || goalLower.includes('clean') || goalLower.includes('perf')) {
    tasks.push({
      title: 'Refactor codebase components and optimize imports',
      description: 'Audit file imports, clean up redundant utilities, and compress bundle sizes.',
      agent_id: openClawId || codexId,
      estimated_min: 25,
      order_index: phaseIndex++
    })
  }

  // Fallback default task if no keywords match
  if (phaseIndex === 2) {
    tasks.push({
      title: 'Implement core logic and modules',
      description: 'Code the main logic modules required to fulfill the mission objectives.',
      agent_id: codexId || antigravityId,
      estimated_min: 45,
      order_index: phaseIndex++
    })
  }

  // Phase 4: QA & Testing
  tasks.push({
    title: 'Run test suite and verify QA constraints',
    description: 'Ensure clean builds, check TypeScript, and let OpenClaw or Codex perform the verification pass.',
    agent_id: openClawId || codexId || hermesId,
    estimated_min: 15,
    order_index: phaseIndex++
  })

  // Phase 5: Handoff & Summarization
  tasks.push({
    title: 'Write handoff documentation and sync memories',
    description: 'Create markdown release specs, compile memory points, and push summaries to Logseq graph.',
    agent_id: logseqId || hermesId || openClawId,
    estimated_min: 10,
    order_index: phaseIndex++
  })

  return tasks
}

export async function generateMissionPlanWithHermes(
  input: {
    title: string
    goal: string
    template: string
    agentIds: string[]
    projectId?: string
  },
  availableAgents: PlannerAgent[],
): Promise<GeneratedTask[]> {
  const workerUrl = getWorkerBaseUrl()
  const response = await fetch(`${workerUrl}/missions/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: input.title,
      goal: input.goal,
      template: input.template,
      project_id: input.projectId,
      selected_agent_ids: input.agentIds,
      available_agents: availableAgents,
    }),
  })

  const payload = (await response.json()) as HermesPlannerResponse
  if (!response.ok) {
    const details = [payload.error]
    if (payload.stderr) details.push(payload.stderr)
    else if (payload.outputPreview) details.push(payload.outputPreview)
    if (payload.commandTemplate) details.push(`Template: ${payload.commandTemplate}`)
    throw new Error(details.filter(Boolean).join(' | ') || 'Hermes planner request failed.')
  }

  if (!Array.isArray(payload.tasks) || payload.tasks.length === 0) {
    throw new Error(payload.error || 'Hermes planner returned no tasks.')
  }

  return payload.tasks.map((task, idx) => ({
    title: task.title,
    description: task.description,
    agent_id: task.agent_id,
    estimated_min: Math.max(10, Math.min(180, Math.round(task.estimated_min || 20))),
    order_index: idx,
  }))
}
