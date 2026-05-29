import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { getProjects, getAgents } from '../lib/supabase/queries'
import { createMission, launchMission } from '../lib/supabase/mutations'
import { generateMissionPlan, generateMissionPlanWithHermes } from '../lib/mission-planner'
import type { GeneratedTask } from '../lib/mission-planner'
import { calculateRiskScore } from '../lib/risk'
import { useWorkspace } from '../lib/workspace-context'
import { AgentLogo } from '../components/AgentLogo'
import type { Project, Agent } from 'shared'
import { Workflow, Sparkles, Play, Save, ShieldAlert } from 'lucide-react'

export const Route = createFileRoute('/missions/new')({ component: CreateMission })

const templates = [
  'Full-Stack Feature Delivery',
  'Bug Fix & Refactor',
  'UI/UX Screen Build',
  'Documentation Generation',
  'Codebase Analysis',
  'Test & QA Pass',
  'Product Planning',
]

const goalSamples: Record<string, string> = {
  'Full-Stack Feature Delivery': 'Develop Stripe checkout integration with automated payment logs and invoice pdf export.',
  'Bug Fix & Refactor': 'Audit src/lib/supabase modules, refactor redundant connections and align typed return schemas.',
  'UI/UX Screen Build': 'Design a responsive dark-mode context pack sidebar with animated glassmorphism progress tabs.',
  'Documentation Generation': 'Compile a comprehensive API release spec document and import memory nodes to Logseq journal.',
  'Codebase Analysis': 'Index local workspace repositories and synthesize component relationships onto Graphify canvas.',
  'Test & QA Pass': 'Run the complete vitest suite, mock Stripe payment loops and verify sandbox environment configurations.',
  'Product Planning': 'Evaluate coordination schemas for AI coding agents and outline next milestones for Agentic OS.',
}

function CreateMission() {
  const navigate = useNavigate()
  const { activeProject } = useWorkspace()
  const [projects, setProjects] = useState<Project[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)

  const [title, setTitle] = useState('')
  const [goal, setGoal] = useState('')
  const [projectId, setProjectId] = useState('')
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium')
  const [template, setTemplate] = useState('Full-Stack Feature Delivery')
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([])
  const [tasks, setTasks] = useState<GeneratedTask[]>([])
  const [isSynthesizing, setIsSynthesizing] = useState(false)
  const [planSource, setPlanSource] = useState<'hermes' | 'fallback' | null>(null)
  const [planNotice, setPlanNotice] = useState('')

  const [hasFileWrites, setHasFileWrites] = useState(true)
  const [hasTerminal, setHasTerminal] = useState(true)
  const [hasMigration, setHasMigration] = useState(false)
  const [hasNetwork, setHasNetwork] = useState(false)

  useEffect(() => {
    async function loadData() {
      try {
        const [projList, agentList] = await Promise.all([getProjects(), getAgents()])
        setProjects(projList); setAgents(agentList)
        
        // Use active workspace project if available, otherwise fallback to first
        const initialProjId = activeProject?.id || (projList.length > 0 ? projList[0].id : '')
        setProjectId(initialProjId)
        
        const defaults = agentList
          .filter(a => a.name.includes('Hermes') || a.name.includes('Antigravity'))
          .map(a => a.id)
        setSelectedAgentIds(defaults.length > 0 ? defaults : agentList.slice(0, 2).map(a => a.id))
      } catch (e) { console.error(e) }
      finally { setLoading(false) }
    }
    loadData()
  }, [activeProject?.id])

  const handleTemplateChange = (tmpl: string) => {
    setTemplate(tmpl)
    if (goalSamples[tmpl]) {
      setGoal(goalSamples[tmpl])
      if (!title) setTitle(`${tmpl}: ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`)
    }
  }

  const handleGeneratePlan = async () => {
    if (!goal) return
    setIsSynthesizing(true)
    setPlanNotice('')

    const agentIds = selectedAgentIds.length > 0 ? selectedAgentIds : agents.slice(0, 1).map(a => a.id)
    const plannerAgents = agents
      .filter(agent => agentIds.includes(agent.id))
      .map(a => ({ id: a.id, name: a.name, role: a.role }))
    try {
      const generated = await generateMissionPlanWithHermes(
        {
          title: title || 'Unnamed Mission',
          goal,
          template,
          agentIds,
          projectId: projectId || undefined,
        },
        plannerAgents,
      )
      setTasks(generated)
      setPlanSource('hermes')
    } catch (error) {
      const fallback = generateMissionPlan(
        { title: title || 'Unnamed Mission', goal, template, agentIds },
        plannerAgents,
      )
      setTasks(fallback)
      setPlanSource('fallback')
      const errorLine =
        error instanceof Error
          ? error.message.replace(/\s+/g, ' ').slice(0, 220)
          : 'Unknown Hermes planner failure.'
      setPlanNotice(
        `Hermes planner unavailable: ${errorLine} Using fallback synthesis.`,
      )
    } finally {
      const text = (title + ' ' + goal).toLowerCase()
      setHasMigration(text.includes('database') || text.includes('db') || text.includes('migration'))
      setHasNetwork(text.includes('stripe') || text.includes('payment') || text.includes('api'))
      setIsSynthesizing(false)
    }
  }

  const riskAssessment = calculateRiskScore({ fileWrites: hasFileWrites, terminalCommands: hasTerminal, databaseMigrations: hasMigration, externalNetwork: hasNetwork, gitOperations: false, dependencyInstall: hasNetwork, deleteOperations: false, systemCommands: false })
  const estimatedCost = tasks.length * 0.08 + (riskAssessment.score > 50 ? 0.25 : 0.1)
  const estimatedTimeSec = tasks.reduce((acc, t) => acc + t.estimated_min, 0)

  const handleSave = async (launch: boolean) => {
    if (!title || !goal) return
    try {
      const formattedTasks = tasks.map(t => ({
        title: t.title, description: t.description, agent_id: t.agent_id,
        status: 'queued' as const, progress: 0, estimated_min: t.estimated_min, order_index: t.order_index,
      }))
      const tasksToInsert = formattedTasks.length > 0 ? formattedTasks : [{
        title: 'Initial Scope Analysis', description: 'Analyze goal parameters',
        agent_id: selectedAgentIds[0], status: 'queued' as const,
        progress: 0, estimated_min: 15, order_index: 0,
      }]
      const created = await createMission({
        project_id: projectId || undefined, title, goal, priority,
        status: 'draft', progress: 0,
        estimated_cost: parseFloat(estimatedCost.toFixed(2)),
        estimated_time: estimatedTimeSec,
        deadline: new Date(Date.now() + 86400000 * 3).toISOString(),
      }, tasksToInsert)
      if (launch) {
        await launchMission(created.id)
        navigate({ to: '/missions/$missionId', params: { missionId: created.id } })
      } else {
        navigate({ to: '/missions' })
      }
    } catch (e) { console.error(e) }
  }

  const toggleAgent = (id: string) =>
    setSelectedAgentIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  const riskColor =
    riskAssessment.level === 'high' ? 'text-destructive' :
    riskAssessment.level === 'medium' ? 'text-amber-400' : 'text-emerald-400'

  const riskDot =
    riskAssessment.level === 'high' ? 'bg-destructive' :
    riskAssessment.level === 'medium' ? 'bg-amber-400' : 'bg-emerald-400'

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6 max-w-6xl">
          <div className="space-y-2">
            <div className="skeleton h-7 w-52 rounded-lg" />
            <div className="skeleton h-4 w-80 rounded-md" />
          </div>
          <div className="grid grid-cols-3 gap-5">
            <div className="col-span-2 skeleton h-[480px] rounded-2xl" />
            <div className="space-y-4">
              <div className="skeleton h-52 rounded-2xl" />
              <div className="skeleton h-48 rounded-2xl" />
            </div>
          </div>
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <div className="space-y-6 max-w-6xl">

        {/* Header */}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
            New Mission
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Create AI Mission Scope
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Specify goals, assign agents, assemble memory presets, and synthesize tasks.
          </p>
        </div>

        {/* Main 2-col form */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Left: Mission form */}
          <div className="lg:col-span-2 space-y-5">
            <div className="bg-card border border-border rounded-2xl p-6 space-y-5"
              style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>

              {/* Template selector */}
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                  Mission Template
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {templates.map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleTemplateChange(t)}
                      className={[
                        'btn-tactile h-7 px-3 rounded-lg text-xs font-medium border transition-colors',
                        template === t
                          ? 'bg-primary/10 border-primary/20 text-primary'
                          : 'bg-muted border-border text-muted-foreground hover:text-foreground hover:bg-muted/80',
                      ].join(' ')}
                      style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Title + Project */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Mission Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Implement Stripe invoices"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    className="w-full h-10 bg-muted border border-border rounded-xl px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                    style={{ transition: `border-color var(--duration-fast) ease` }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Target Project
                  </label>
                  <select
                    value={projectId}
                    onChange={e => setProjectId(e.target.value)}
                    className="w-full h-10 bg-muted border border-border rounded-xl px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40"
                    style={{ transition: `border-color var(--duration-fast) ease` }}
                  >
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              </div>

              {/* Goal textarea */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                    Mission Goal
                  </label>
                  <button
                    onClick={() => handleTemplateChange(template)}
                    className="text-[10px] text-primary hover:underline flex items-center gap-1 font-mono"
                  >
                    <Sparkles size={10} />
                    Reset sample
                  </button>
                </div>
                <textarea
                  placeholder="Explain the detailed requirements of the codebase task…"
                  value={goal}
                  onChange={e => setGoal(e.target.value)}
                  rows={4}
                  className="w-full bg-muted border border-border rounded-xl p-3 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40 leading-relaxed resize-none"
                  style={{ transition: `border-color var(--duration-fast) ease` }}
                />
              </div>

              {/* Priority + agents */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={e => setPriority(e.target.value as any)}
                    className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div className="md:col-span-2 space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Assigned Agents
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {agents.map(a => {
                      const isSelected = selectedAgentIds.includes(a.id)
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleAgent(a.id)}
                          className={[
                            'btn-tactile flex items-center gap-1.5 h-7 px-3 rounded-lg text-xs font-medium border transition-colors',
                            isSelected
                              ? 'bg-primary/10 border-primary/20 text-primary'
                              : 'bg-muted border-border text-muted-foreground hover:text-foreground',
                          ].join(' ')}
                          style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                        >
                          <AgentLogo
                            agentId={a.id}
                            name={a.name}
                            className="h-5 w-5 rounded-md border-border/70"
                            imageClassName="p-0.5"
                          />
                          {a.name.split(' ')[0]}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Generate plan */}
              <div className="pt-2 border-t border-border/40">
                <button
                  type="button"
                  onClick={handleGeneratePlan}
                  disabled={!goal || isSynthesizing}
                  className="btn-tactile w-full h-10 bg-muted border border-border text-foreground/80 rounded-xl text-xs font-semibold hover:bg-muted/80 hover:border-primary/30 flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                  style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease, border-color var(--duration-fast) ease` }}
                >
                  <Sparkles size={13} className="text-primary" />
                  {isSynthesizing ? 'Synthesizing with Hermes...' : 'Synthesize Task Plan'}
                </button>
              </div>
            </div>

            {/* Generated tasks */}
            {tasks.length > 0 && (
              <div className="bg-card border border-border rounded-2xl overflow-hidden"
                style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
                <div className="flex items-center justify-between px-5 py-4 border-b border-border/50">
                  <h3 className="text-sm font-semibold text-foreground">Synthesized Task Plan</h3>
                  <div className="flex items-center gap-2">
                    {planSource && (
                      <span
                        className={[
                          'text-[9px] uppercase tracking-wide font-mono px-2 py-1 rounded border',
                          planSource === 'hermes'
                            ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                            : 'text-amber-300 border-amber-500/30 bg-amber-500/10',
                        ].join(' ')}
                      >
                        {planSource === 'hermes' ? 'Hermes' : 'Fallback'}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-muted-foreground">{tasks.length} tasks</span>
                  </div>
                </div>
                {planNotice && (
                  <div className="px-5 py-2.5 border-b border-border/50 bg-amber-500/5 text-[10px] text-amber-300 font-mono">
                    {planNotice}
                  </div>
                )}
                <div className="divide-y divide-border/40">
                  {tasks.map((t, idx) => {
                    const matchedAgent = agents.find(a => a.id === t.agent_id)
                    return (
                      <div key={idx} className="flex gap-4 px-5 py-3.5">
                        <div className="h-6 w-6 rounded-lg bg-primary/8 border border-primary/15 text-[9px] font-bold font-mono text-primary flex items-center justify-center flex-shrink-0">
                          {idx + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-foreground">{t.title}</p>
                          <p className="text-[10px] text-muted-foreground font-mono mt-0.5 leading-relaxed">{t.description}</p>
                          <div className="flex items-center gap-4 mt-1.5 text-[9px] font-mono text-muted-foreground">
                            <span>Est. <strong className="text-foreground/60">{t.estimated_min}m</strong></span>
                            {matchedAgent && (
                              <span>Agent: <strong className="text-primary">{matchedAgent.name}</strong></span>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: risk + launch */}
          <div className="space-y-4">
            {/* Risk panel */}
            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border/50">
                <ShieldAlert size={14} className="text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground">Risk Assessment</h3>
              </div>
              <div className="divide-y divide-border/40">
                {[
                  { label: 'File Writes', value: hasFileWrites, set: setHasFileWrites },
                  { label: 'Terminal Commands', value: hasTerminal, set: setHasTerminal },
                  { label: 'DB Migrations', value: hasMigration, set: setHasMigration },
                  { label: 'External Network', value: hasNetwork, set: setHasNetwork },
                ].map(({ label, value, set }) => (
                  <div key={label} className="flex items-center justify-between px-5 py-3">
                    <span className="text-xs text-foreground/80">{label}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={value}
                      onClick={() => set(!value)}
                      className={`relative h-5 w-9 rounded-full border flex-shrink-0 cursor-pointer ${value ? 'bg-primary/20 border-primary/30' : 'bg-muted border-border'}`}
                      style={{ transition: `background-color var(--duration-fast) ease, border-color var(--duration-fast) ease` }}
                    >
                      <span
                        className={`absolute top-0.5 h-4 w-4 rounded-full ${value ? 'bg-primary' : 'bg-muted-foreground/40'}`}
                        style={{
                          left: value ? '17px' : '2px',
                          transition: `left var(--duration-base) var(--ease-spring), background-color var(--duration-fast) ease`,
                        }}
                      />
                    </button>
                  </div>
                ))}
              </div>
              <div className="px-5 py-4 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium">
                      Threat level
                    </p>
                    <p className={`text-base font-bold uppercase tracking-wide mt-0.5 ${riskColor}`}>
                      {riskAssessment.level} ({riskAssessment.score}/100)
                    </p>
                  </div>
                  <span className={`h-3 w-3 rounded-full ${riskDot}`} />
                </div>
              </div>
            </div>

            {/* Execution summary + launch */}
            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="px-5 py-4 border-b border-border/50">
                <h3 className="text-sm font-semibold text-foreground">Execution Summary</h3>
              </div>
              <div className="px-5 py-4 space-y-4">
                <div className="space-y-2 text-xs font-mono">
                  {[
                    { label: 'Est. cost', value: `$${estimatedCost.toFixed(2)}` },
                    { label: 'Est. runtime', value: `~${estimatedTimeSec}m` },
                    { label: 'Approvals required', value: riskAssessment.score > 40 ? 'Yes (Interactive)' : 'No (Auto)' },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex justify-between">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="text-foreground/80">{value}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-2 pt-2 border-t border-border/40">
                  <button
                    type="button"
                    onClick={() => handleSave(true)}
                    disabled={!title || !goal || tasks.length === 0}
                    className="btn-tactile w-full h-11 bg-primary text-primary-foreground rounded-xl text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40"
                    style={{ transition: `opacity var(--duration-fast) ease` }}
                  >
                    <Play size={14} />
                    Launch Mission
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave(false)}
                    disabled={!title || !goal}
                    className="btn-tactile w-full h-10 bg-muted border border-border text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
                    style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                  >
                    <Save size={13} />
                    Save Draft
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
