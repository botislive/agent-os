import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import AppShell from '../components/AppShell'
import { AgentLogo } from '../components/AgentLogo'
import { useAccessibility } from '../lib/accessibility'
import { updateSettings } from '../lib/supabase/mutations'
import { getSettings } from '../lib/supabase/queries'
import {
  buildAgentCatalog,
  buildRuntimeSettings,
  createSettingsPayload,
} from '../lib/runtime-config'
import type {
  PrimaryAgentId,
  RuntimeSettingsDraft,
} from '../lib/runtime-config'
import {
  loadCachedRuntimeSettings,
  saveCachedRuntimeSettings,
} from '../lib/runtime-storage'
import {
  Bolt,
  Check,
  Database,
  KeyRound,
  Lock,
  Orbit,
  RefreshCw,
  Server,
  Shield,
} from 'lucide-react'

export const Route = createFileRoute('/settings')({ component: Settings })

type ToolStatus = {
  available: boolean
  details?: string
}

type WorkerStatusResponse = {
  status: string
  tools: Record<string, ToolStatus>
}

function Toggle({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  ariaLabel: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={[
        'relative h-5 w-9 rounded-full border transition-colors',
        checked ? 'border-primary/40 bg-primary/15' : 'border-border bg-muted',
      ].join(' ')}
    >
      <span
        className={[
          'absolute top-0.5 h-4 w-4 rounded-full transition-all',
          checked ? 'left-[17px] bg-primary' : 'left-0.5 bg-muted-foreground/40',
        ].join(' ')}
      />
    </button>
  )
}

function Settings() {
  const agentCatalog = useMemo(() => buildAgentCatalog(), [])
  const { preferences, setPreference } = useAccessibility()
  const cached = loadCachedRuntimeSettings()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [syncingTools, setSyncingTools] = useState(false)
  const [toolStatuses, setToolStatuses] = useState<Record<string, ToolStatus | undefined>>({})
  const [runtime, setRuntime] = useState<RuntimeSettingsDraft>(
    cached || {
      supabaseUrl: '',
      supabaseAnonKey: '',
      workerUrl: 'http://localhost:8787',
      graphifyIndexPath: '',
      logseqGraphPath: '',
      requireApprovals: true,
      allowTerminal: true,
      allowGitPush: false,
      primaryAgentId: 'hermes',
      agentKeys: {
        hermes: '',
        codex_plus: '',
        openclaw: '',
        antigravity: '',
      },
    },
  )

  useEffect(() => {
    async function load() {
      try {
        const settings = await getSettings()
        const nextRuntime = buildRuntimeSettings(settings)
        setRuntime(nextRuntime)
        saveCachedRuntimeSettings(nextRuntime)
      } catch (error) {
        console.error('Failed to load settings from Supabase, using local cache.', error)
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [])

  useEffect(() => {
    if (!loading) {
      saveCachedRuntimeSettings(runtime)
    }
  }, [loading, runtime])

  const refreshToolStatuses = async () => {
    setSyncingTools(true)
    try {
      const response = await fetch(`${runtime.workerUrl}/tools/status`)
      if (!response.ok) {
        throw new Error(`Worker returned ${response.status}`)
      }

      const data = (await response.json()) as WorkerStatusResponse
      setToolStatuses(data.tools)
    } catch (error) {
      console.error('Failed to fetch tool status:', error)
      setToolStatuses({
        worker: { available: false, details: 'Worker unreachable' },
      })
    } finally {
      setSyncingTools(false)
    }
  }

  useEffect(() => {
    if (!loading) {
      refreshToolStatuses()
    }
  }, [loading])

  const handleSave = async () => {
    setSaving(true)
    try {
      await updateSettings(createSettingsPayload(runtime))
      saveCachedRuntimeSettings(runtime)
      setSaved(true)
      await refreshToolStatuses()
      window.setTimeout(() => setSaved(false), 2500)
    } catch (error) {
      console.error('Failed to save settings:', error)
    } finally {
      setSaving(false)
    }
  }

  const setAgentKey = (agentId: keyof RuntimeSettingsDraft['agentKeys'], value: string) => {
    setRuntime(current => ({
      ...current,
      agentKeys: {
        ...current.agentKeys,
        [agentId]: value,
      },
    }))
  }

  const setPrimaryAgent = (primaryAgentId: PrimaryAgentId) => {
    setRuntime(current => ({ ...current, primaryAgentId }))
  }

  const isPrimaryAgent = (agentId: string): agentId is PrimaryAgentId =>
    agentId === 'hermes' || agentId === 'codex_plus' || agentId === 'openclaw' || agentId === 'antigravity'

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6 max-w-6xl">
          <div className="space-y-2">
            <div className="skeleton h-7 w-64 rounded-lg" />
            <div className="skeleton h-4 w-96 rounded-md" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="skeleton h-80 rounded-2xl" />
            <div className="skeleton h-80 rounded-2xl" />
            <div className="skeleton h-80 rounded-2xl" />
          </div>
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <div className="max-w-6xl space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Configuration
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Local Runtime Settings
            </h1>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
              Connect Hermes, Codex Plus, OpenClaw, Antigravity 2.0, Graphify, and Logseq to the local worker.
              Supabase remains the system of record, while this page caches the latest settings in local storage for offline recovery.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className={[
              'btn-tactile h-10 px-4 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors',
              saved
                ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                : 'bg-primary text-primary-foreground hover:opacity-90',
            ].join(' ')}
          >
            {saved ? <Check size={14} /> : <Database size={14} />}
            {saving ? 'Saving…' : saved ? 'Saved' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_0.85fr] gap-5">
          <div className="space-y-5">
            <section className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Agent Connectors</h2>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Pick the primary orchestrator and store the CLI-backed credentials used by the worker.
                  </p>
                </div>
                <Bolt size={15} className="text-primary" />
              </div>

              <div className="divide-y divide-border/50">
                {agentCatalog.map(agent => {
                  const isPrimary = runtime.primaryAgentId === agent.id
                  const isKeyed = agent.id in runtime.agentKeys
                  const keyValue = isKeyed ? runtime.agentKeys[agent.id as keyof RuntimeSettingsDraft['agentKeys']] : ''
                  const status = toolStatuses[agent.id]
                  const primaryAgentId = isPrimaryAgent(agent.id) ? agent.id : null

                  return (
                    <div key={agent.id} className="px-5 py-4 space-y-3">
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <AgentLogo
                            agentId={agent.id}
                            name={agent.name}
                            className="h-11 w-11 rounded-2xl"
                            imageClassName="p-2"
                          />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-foreground">{agent.name}</h3>
                              {agent.id === runtime.primaryAgentId && (
                                <span className="text-[9px] uppercase font-mono px-2 py-0.5 rounded border border-primary/20 bg-primary/10 text-primary">
                                  Primary
                                </span>
                              )}
                              {status ? (
                                <span
                                  className={[
                                    'text-[9px] uppercase font-mono px-2 py-0.5 rounded border',
                                    status.available
                                      ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
                                      : 'border-destructive/20 bg-destructive/10 text-destructive',
                                  ].join(' ')}
                                >
                                  {status.available ? 'Ready' : 'Missing'}
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-1">{agent.description}</p>
                            <p className="text-[10px] text-muted-foreground font-mono mt-1">{agent.command_template}</p>
                          </div>
                        </div>

                        {primaryAgentId ? (
                          <button
                            type="button"
                            onClick={() => setPrimaryAgent(primaryAgentId)}
                            className={[
                              'btn-tactile h-8 px-3 rounded-lg text-[11px] font-semibold border transition-colors',
                              isPrimary
                                ? 'bg-primary/10 border-primary/20 text-primary'
                                : 'bg-muted border-border text-muted-foreground hover:text-foreground',
                            ].join(' ')}
                          >
                            {isPrimary ? 'Primary agent' : 'Set primary'}
                          </button>
                        ) : null}
                      </div>

                      {isKeyed ? (
                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                            API / access token
                          </label>
                          <input
                            type="password"
                            value={keyValue}
                            onChange={event =>
                              setAgentKey(agent.id as keyof RuntimeSettingsDraft['agentKeys'], event.target.value)
                            }
                            placeholder={`Optional token for ${agent.name}`}
                            className="w-full h-9 rounded-lg border border-border bg-muted px-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                          />
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
                <Server size={14} className="text-muted-foreground" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Infrastructure</h2>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Worker, Supabase, Graphify, and Logseq connection targets.
                  </p>
                </div>
              </div>

              <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Supabase URL
                  </label>
                  <input
                    type="text"
                    value={runtime.supabaseUrl}
                    onChange={event => setRuntime(current => ({ ...current, supabaseUrl: event.target.value }))}
                    className="w-full h-9 rounded-lg border border-border bg-muted px-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Supabase anon key
                  </label>
                  <input
                    type="password"
                    value={runtime.supabaseAnonKey}
                    onChange={event => setRuntime(current => ({ ...current, supabaseAnonKey: event.target.value }))}
                    className="w-full h-9 rounded-lg border border-border bg-muted px-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Worker URL
                  </label>
                  <input
                    type="text"
                    value={runtime.workerUrl}
                    onChange={event => setRuntime(current => ({ ...current, workerUrl: event.target.value }))}
                    className="w-full h-9 rounded-lg border border-border bg-muted px-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Graphify index path
                  </label>
                  <input
                    type="text"
                    value={runtime.graphifyIndexPath}
                    onChange={event => setRuntime(current => ({ ...current, graphifyIndexPath: event.target.value }))}
                    className="w-full h-9 rounded-lg border border-border bg-muted px-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                    Logseq graph path
                  </label>
                  <input
                    type="text"
                    value={runtime.logseqGraphPath}
                    onChange={event => setRuntime(current => ({ ...current, logseqGraphPath: event.target.value }))}
                    className="w-full h-9 rounded-lg border border-border bg-muted px-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                  />
                </div>
              </div>
            </section>
          </div>

          <div className="space-y-5">
            <section className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Runtime Health</h2>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Probe the worker and local integrations from the current browser session.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={refreshToolStatuses}
                  disabled={syncingTools}
                  className="btn-tactile h-8 px-3 rounded-lg border border-border bg-muted text-[11px] font-semibold text-muted-foreground hover:text-foreground flex items-center gap-2"
                >
                  <RefreshCw size={12} className={syncingTools ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>

              <div className="divide-y divide-border/50">
                {[
                  { key: 'worker', label: 'Local Worker' },
                  { key: 'supabase', label: 'Supabase', agentId: 'supabase' },
                  { key: 'graphify', label: 'Graphify', agentId: 'graphify' },
                  { key: 'logseq', label: 'Logseq', agentId: 'logseq' },
                  { key: 'hermes', label: 'Hermes CLI', agentId: 'hermes' },
                  { key: 'codex_plus', label: 'Codex Plus CLI', agentId: 'codex_plus' },
                  { key: 'openclaw', label: 'OpenClaw CLI', agentId: 'openclaw' },
                  { key: 'antigravity', label: 'Antigravity 2.0 CLI', agentId: 'antigravity' },
                ].map(item => {
                  const status = toolStatuses[item.key]

                  return (
                    <div key={item.key} className="px-5 py-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.agentId ? (
                          <AgentLogo
                            agentId={item.agentId}
                            name={item.label}
                            className="h-9 w-9 rounded-xl"
                            imageClassName="p-1.5"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-[10px] font-semibold text-muted-foreground">
                            {item.label.slice(0, 1)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground">{item.label}</p>
                          <p className="text-[10px] text-muted-foreground font-mono mt-1">
                            {status?.details || 'No status reported yet.'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={[
                          'text-[10px] uppercase font-mono px-2 py-1 rounded border',
                          status?.available
                            ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
                            : 'border-border bg-muted text-muted-foreground',
                        ].join(' ')}
                      >
                        {status?.available ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
                <Shield size={14} className="text-muted-foreground" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Safety Policy</h2>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    These flags drive the worker approval flow and local command gate.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-border/50">
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Require approvals for writes</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Pause risky mission steps and create approval records before execution.
                    </p>
                  </div>
                  <Toggle
                    checked={runtime.requireApprovals}
                    ariaLabel="Require approvals for writes"
                    onChange={value => setRuntime(current => ({ ...current, requireApprovals: value }))}
                  />
                </div>

                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Allow terminal commands</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Enables actual CLI execution from the worker instead of read-only simulation.
                    </p>
                  </div>
                  <Toggle
                    checked={runtime.allowTerminal}
                    ariaLabel="Allow terminal commands"
                    onChange={value => setRuntime(current => ({ ...current, allowTerminal: value }))}
                  />
                </div>

                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Allow git push</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Leaves local commits available while still blocking remote pushes unless enabled here.
                    </p>
                  </div>
                  <Toggle
                    checked={runtime.allowGitPush}
                    ariaLabel="Allow git push"
                    onChange={value => setRuntime(current => ({ ...current, allowGitPush: value }))}
                  />
                </div>
              </div>
            </section>

            <section className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
                <Orbit size={14} className="text-muted-foreground" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Accessibility</h2>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    These toggles now update global UI behavior immediately and persist in the browser.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-border/50">
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Reduce motion</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Disables smooth scrolling, long transitions, and repeated animation where possible.
                    </p>
                  </div>
                  <Toggle
                    checked={preferences.reduceMotion}
                    ariaLabel="Reduce motion"
                    onChange={value => setPreference('reduceMotion', value)}
                  />
                </div>

                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">High contrast</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Strengthens text, borders, and focus visibility across the interface.
                    </p>
                  </div>
                  <Toggle
                    checked={preferences.highContrast}
                    ariaLabel="High contrast"
                    onChange={value => setPreference('highContrast', value)}
                  />
                </div>

                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Larger text</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Increases the base application text size for denser control-heavy screens.
                    </p>
                  </div>
                  <Toggle
                    checked={preferences.largeText}
                    ariaLabel="Larger text"
                    onChange={value => setPreference('largeText', value)}
                  />
                </div>
              </div>
            </section>

            <section className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
                <KeyRound size={14} className="text-muted-foreground" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Persistence Notes</h2>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Saving writes to Supabase and immediately mirrors the same payload into browser local storage.
                  </p>
                </div>
              </div>
              <div className="px-5 py-4 space-y-3 text-[11px] text-muted-foreground">
                <p>The worker uses the settings table as the source of truth for mission execution.</p>
                <p>The browser cache is only a resilience layer for page reloads or temporary Supabase outages.</p>
                <p>After changing the Supabase URL or anon key, reload the web app so the client reconnects with the new credentials.</p>
              </div>
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
