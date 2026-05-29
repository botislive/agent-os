import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { AgentLogo } from '../components/AgentLogo'
import { getAgents, getUsageAnalytics } from '../lib/supabase/queries'
import { updateAgent, createAgent, deleteAgent } from '../lib/supabase/mutations'
import { supabase } from '../lib/supabase/client'
import type { Agent, UsageEvent } from 'shared'
import { buildAgentUsageSummaries } from '../lib/analytics'
import {
  Sliders,
  Save,
  Plus,
  ShieldCheck,
  ShieldOff,
  Terminal,
  Trash2,
} from 'lucide-react'

export const Route = createFileRoute('/agents')({ component: AgentsRegistry })

function AgentsRegistry() {
  const [agents, setAgents] = useState<Agent[]>([])
  const [usage, setUsage] = useState<UsageEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null)

  const [editMode, setEditMode] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [provider, setProvider] = useState('')
  const [modelOrTool, setModelOrTool] = useState('')
  const [description, setDescription] = useState('')
  const [commandTemplate, setCommandTemplate] = useState('')
  const [maxRuntime, setMaxRuntime] = useState(60)
  const [windowHours, setWindowHours] = useState(5)
  const [tokenQuota, setTokenQuota] = useState(100000)
  const [spendLimit, setSpendLimit] = useState(25)
  const [deleting, setDeleting] = useState(false)

  const loadData = async () => {
    try {
      const [data, usageList] = await Promise.all([
        getAgents(),
        getUsageAnalytics(),
      ])
      setAgents(data)
      setUsage(usageList)
      setSelectedAgent((prev) => {
        if (data.length === 0) return null
        if (!prev) return data[0]
        const matched = data.find((agent) => agent.id === prev.id)
        return matched || data[0]
      })
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()

    const channel = supabase
      .channel('agents-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, () => { loadData() })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    if (selectedAgent) {
      setName(selectedAgent.name)
      setRole(selectedAgent.role)
      setProvider(selectedAgent.provider)
      setModelOrTool(selectedAgent.model_or_tool)
      setDescription(selectedAgent.description || '')
      setCommandTemplate(selectedAgent.command_template || '')
      setMaxRuntime(selectedAgent.max_runtime_min)
      setWindowHours(Number(selectedAgent.limits?.window_hours ?? 5))
      setTokenQuota(Number(selectedAgent.limits?.token_quota ?? 100000))
      setSpendLimit(Number(selectedAgent.limits?.spend_limit_usd ?? 25))
    }
  }, [selectedAgent])

  const handleSave = async () => {
    if (!selectedAgent) return
    try {
      await updateAgent(selectedAgent.id, {
        name, role, provider,
        model_or_tool: modelOrTool,
        description,
        command_template: commandTemplate,
        max_runtime_min: maxRuntime,
        limits: {
          window_hours: windowHours,
          token_quota: tokenQuota,
          spend_limit_usd: spendLimit,
        },
      })
      setEditMode(false)
      await loadData()
    } catch (e) {
      console.error(e)
    }
  }

  const handleCreateAgent = async () => {
    try {
      const fresh = await createAgent({
        name: 'Custom Local Agent',
        role: 'Custom workflow participant',
        provider: 'External CLI',
        model_or_tool: 'custom-cli',
        description: 'Attach another local CLI or agent runtime to the mission system.',
        command_template: 'custom-cli --cwd {repoPath} --prompt {taskPrompt}',
        status: 'idle',
        enabled: true,
        success_rate: 94,
        usage_today: 0,
        max_runtime_min: 45,
        permissions: { fileWrite: true, terminalExec: true },
      })
      await loadData()
      setSelectedAgent(fresh)
    } catch (e) {
      console.error(e)
    }
  }

  const handleDeleteAgent = async () => {
    if (!selectedAgent || deleting) return
    const confirmed = window.confirm(`Delete "${selectedAgent.name}"? This cannot be undone.`)
    if (!confirmed) return

    try {
      setDeleting(true)
      await deleteAgent(selectedAgent.id)
      setEditMode(false)
      await loadData()
    } catch (e) {
      console.error(e)
    } finally {
      setDeleting(false)
    }
  }

  // Skeleton loader
  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <div className="skeleton h-7 w-52 rounded-lg" />
              <div className="skeleton h-4 w-72 rounded-md" />
            </div>
            <div className="skeleton h-10 w-36 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="skeleton h-20 rounded-xl" />
              ))}
            </div>
            <div className="skeleton h-[500px] rounded-2xl" />
          </div>
        </div>
      </AppShell>
    )
  }

  const liveSummaries = buildAgentUsageSummaries(usage, agents)
  const selectedAgentSummary = selectedAgent
    ? liveSummaries.find(summary => summary.id === selectedAgent.id)
    : null

  return (
    <AppShell>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Infrastructure
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              AI Workforce Registry
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Register, configure, and inspect permission boundaries for AI agents.
            </p>
          </div>
          <button
            onClick={handleCreateAgent}
            className="btn-tactile flex items-center gap-2 px-4 h-10 bg-primary text-primary-foreground rounded-xl text-sm font-semibold whitespace-nowrap flex-shrink-0 hover:opacity-90"
            style={{ transition: `opacity var(--duration-fast) ease` }}
          >
            <Plus size={15} />
            New Agent
          </button>
        </div>

        {/* Layout: list + inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Agent list — using divide-y pattern, not card-per-agent */}
          <div className="lg:col-span-2">
            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.35)' }}>
              {agents.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted-foreground">
                  <Terminal size={24} className="opacity-30" />
                  <p className="text-sm">No agents registered.</p>
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {agents.map((agt, i) => {
                    const isSelected = selectedAgent?.id === agt.id
                    return (
                      <button
                        key={agt.id}
                        onClick={() => { setSelectedAgent(agt); setEditMode(false) }}
                        className={[
                          'cascade-item w-full flex items-center gap-4 px-5 py-4 text-left transition-colors',
                          isSelected
                            ? 'bg-primary/5 border-l-2 border-l-primary'
                            : 'hover:bg-muted/40 border-l-2 border-l-transparent',
                        ].join(' ')}
                        style={
                          { '--i': i % 6, transition: `background-color var(--duration-fast) ease` } as React.CSSProperties
                        }
                      >
                        <AgentLogo
                          agentId={agt.id}
                          name={agt.name}
                          className="h-9 w-9 rounded-xl"
                          imageClassName="p-1.5"
                        />

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className={`text-sm font-semibold ${isSelected ? 'text-foreground' : 'text-foreground/80'}`}>
                              {agt.name}
                            </span>
                            <span className="flex items-center gap-1 text-[9px] font-mono text-emerald-400 bg-emerald-500/8 border border-emerald-500/15 px-1.5 py-0.5 rounded uppercase">
                              <span className="h-1 w-1 bg-emerald-400 rounded-full animate-ping" />
                              Online
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground font-mono truncate">{agt.role}</p>
                        </div>

                        {/* Score bar */}
                        <div className="hidden sm:flex flex-col items-end gap-1 flex-shrink-0">
                          <span className="text-[9px] font-mono text-muted-foreground">{agt.success_rate}% score</span>
                          <div className="w-16 bg-muted h-[3px] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-400 rounded-full"
                              style={{ width: `${agt.success_rate}%` }}
                            />
                          </div>
                        </div>

                        {/* Model tag */}
                        <span className="hidden md:block text-[9px] font-mono text-muted-foreground bg-muted px-2 py-1 rounded flex-shrink-0">
                          {agt.model_or_tool}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Inspector panel */}
          <div className="bg-card border border-border rounded-2xl p-5 flex flex-col"
            style={{ minHeight: '480px', boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.35)' }}>
            {selectedAgent ? (
              <div className="flex flex-col h-full gap-5">
                {/* Inspector header */}
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-border/50">
                  <div className="flex items-start gap-3">
                    <AgentLogo
                      agentId={selectedAgent.id}
                      name={selectedAgent.name}
                      className="h-12 w-12 rounded-2xl"
                      imageClassName="p-2"
                    />
                    <div>
                      <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium">
                        Selected Agent
                      </p>
                      <h2 className="text-base font-bold text-foreground mt-0.5 tracking-tight">
                        {selectedAgent.name}
                      </h2>
                      <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                        {selectedAgent.role}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setEditMode(!editMode)}
                    className={[
                      'btn-tactile p-2 rounded-lg border transition-colors',
                      editMode
                        ? 'bg-primary/10 border-primary/20 text-primary'
                        : 'bg-muted border-border text-muted-foreground hover:text-foreground',
                    ].join(' ')}
                    aria-label="Toggle edit mode"
                    style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                  >
                    <Sliders size={14} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto">
                  {editMode ? (
                    /* Edit Form */
                    <div className="space-y-4">
                      {[
                        { label: 'Agent Name', value: name, setter: setName, type: 'text' },
                        { label: 'Role', value: role, setter: setRole, type: 'text' },
                        { label: 'Provider / Runtime', value: provider, setter: setProvider, type: 'text' },
                        { label: 'Model / CLI Tool', value: modelOrTool, setter: setModelOrTool, type: 'text' },
                      ].map(({ label, value, setter, type }) => (
                        <div key={label} className="space-y-1.5">
                          <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                            {label}
                          </label>
                          <input
                            type={type}
                            value={value}
                            onChange={(e) => setter(e.target.value)}
                            className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                            style={{ transition: `border-color var(--duration-fast) ease` }}
                          />
                        </div>
                      ))}
                      <div className="space-y-1.5">
                        <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                          Objective
                        </label>
                        <textarea
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          rows={3}
                          className="w-full bg-muted border border-border rounded-lg p-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40 resize-none"
                          style={{ transition: `border-color var(--duration-fast) ease` }}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                          Command Template
                        </label>
                        <textarea
                          value={commandTemplate}
                          onChange={(e) => setCommandTemplate(e.target.value)}
                          rows={3}
                          className="w-full bg-muted border border-border rounded-lg p-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40 resize-none"
                          style={{ transition: `border-color var(--duration-fast) ease` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { label: 'Window Hours', value: windowHours, setter: setWindowHours },
                          { label: 'Token Quota', value: tokenQuota, setter: setTokenQuota },
                          { label: 'Spend Limit ($)', value: spendLimit, setter: setSpendLimit },
                        ].map(({ label, value, setter }) => (
                          <div key={label} className="space-y-1.5">
                            <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                              {label}
                            </label>
                            <input
                              type="number"
                              min="0"
                              step={label === 'Spend Limit ($)' ? '0.01' : '1'}
                              value={value}
                              onChange={(e) => setter(Number(e.target.value) || 0)}
                              className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                              style={{ transition: `border-color var(--duration-fast) ease` }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    /* Read-only view */
                    <div className="space-y-5 text-xs">
                      <div>
                        <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-1.5">
                          Objective
                        </span>
                        <p className="text-foreground/80 leading-relaxed font-sans">
                          {selectedAgent.description}
                        </p>
                      </div>

                      <div>
                        <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-1.5">
                          Command Template
                        </span>
                        <p className="text-[10px] text-foreground/80 font-mono leading-relaxed break-all">
                          {selectedAgent.command_template || 'No command template configured.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-4 py-3 border-y border-border/50">
                        <div>
                          <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-1">
                            Provider
                          </span>
                          <strong className="text-foreground/80 font-mono">{selectedAgent.provider}</strong>
                        </div>
                        <div>
                          <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-1">
                            Max Runtime
                          </span>
                          <strong className="text-foreground/80 font-mono">{selectedAgent.max_runtime_min}m</strong>
                        </div>
                        <div>
                          <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-1">
                            Success Rate
                          </span>
                          <strong className="text-emerald-400 font-mono">{selectedAgent.success_rate}%</strong>
                        </div>
                        <div>
                          <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-1">
                            Model
                          </span>
                          <strong className="text-foreground/80 font-mono text-[10px]">{selectedAgent.model_or_tool}</strong>
                        </div>
                      </div>

                      <div>
                        <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-2">
                          Live Usage Window
                        </span>
                        {selectedAgentSummary ? (
                          <div className="space-y-3">
                            <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                              <span>{selectedAgentSummary.windowHours}h rolling window</span>
                              <span>{selectedAgentSummary.requests} requests</span>
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                                <span>Spend</span>
                                <span className="text-foreground/70">
                                  ${selectedAgentSummary.spendUsage.toFixed(2)} / ${selectedAgentSummary.spendLimit.toFixed(2)}
                                </span>
                              </div>
                              <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-primary"
                                  style={{ width: `${selectedAgentSummary.spendRemainingPercent}%` }}
                                />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                                <span>Tokens</span>
                                <span className="text-foreground/70">
                                  {selectedAgentSummary.tokensUsed.toLocaleString()} / {selectedAgentSummary.tokenLimit.toLocaleString()}
                                </span>
                              </div>
                              <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-400"
                                  style={{ width: `${selectedAgentSummary.tokenRemainingPercent}%` }}
                                />
                              </div>
                            </div>
                            <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                              <span>Spend left: ${selectedAgentSummary.spendRemaining.toFixed(2)}</span>
                              <span>{selectedAgentSummary.tokenRemaining.toLocaleString()} tokens left</span>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[10px] text-muted-foreground font-mono">
                            Live usage will appear after telemetry is recorded for this agent.
                          </p>
                        )}
                      </div>

                      {/* Permissions */}
                      <div>
                        <span className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium block mb-2">
                          Permission Bounds
                        </span>
                        <div className="space-y-1.5">
                          {[
                            { label: 'File Writes', granted: selectedAgent.permissions.fileWrite },
                            { label: 'Terminal Exec', granted: selectedAgent.permissions.terminalExec },
                            { label: 'Network Requests', granted: false },
                            { label: 'Secrets Access', granted: false },
                          ].map(({ label, granted }) => (
                            <div key={label} className="flex items-center gap-2.5">
                              {granted
                                ? <ShieldCheck size={13} className="text-emerald-400 flex-shrink-0" />
                                : <ShieldOff size={13} className="text-muted-foreground/50 flex-shrink-0" />}
                              <span className={granted ? 'text-foreground/70' : 'text-muted-foreground/50'}>
                                {label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* CTA */}
                <div className="pt-4 border-t border-border/50 flex-shrink-0">
                  {editMode ? (
                    <button
                      onClick={handleSave}
                      className="btn-tactile w-full h-10 bg-primary text-primary-foreground rounded-xl text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90"
                      style={{ transition: `opacity var(--duration-fast) ease` }}
                    >
                      <Save size={14} />
                      Save Parameters
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => setEditMode(true)}
                        className="btn-tactile h-10 bg-muted border border-border rounded-xl text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/80 flex items-center justify-center gap-2 transition-colors"
                        style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                      >
                        <Sliders size={14} />
                        Configure Scope
                      </button>
                      <button
                        onClick={handleDeleteAgent}
                        disabled={deleting}
                        className="btn-tactile h-10 bg-red-500/8 border border-red-500/30 rounded-xl text-sm font-semibold text-red-300 hover:bg-red-500/12 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
                        style={{ transition: `background-color var(--duration-fast) ease` }}
                      >
                        <Trash2 size={14} />
                        {deleting ? 'Deleting...' : 'Delete Agent'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground font-mono italic">
                Select an agent to inspect.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}
