import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'
import AppShell from '../components/AppShell'
import { useAccessibility } from '../lib/accessibility'
import {
  getMissionById,
  getTasksForMission,
  getLogs,
  getAgentMessages,
  getArtifactsForMission,
  getApprovals,
  getAgents
} from '../lib/supabase/queries'
import { approveApproval, deleteMission, rejectApproval, updateMission, launchMission, restartMission } from '../lib/supabase/mutations'
import { supabase } from '../lib/supabase/client'
import type { Mission, Task, Log, AgentMessage, Artifact, Approval, Agent } from 'shared'
import {
  Play, Pause, Terminal as TermIcon, MessageSquare, FileCheck2,
  Check, X, ShieldAlert, ArrowLeft, CheckCircle, Loader2,
  Trash2, RotateCcw,
} from 'lucide-react'

export const Route = createFileRoute('/missions/$missionId')({ component: MissionDetail })

const statusStyles: Record<string, string> = {
  running:        'bg-blue-500/10 border-blue-500/20 text-blue-400',
  completed:      'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  needs_approval: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
  draft:          'bg-border/60 border-border text-muted-foreground',
  failed:         'bg-destructive/10 border-destructive/20 text-destructive',
}

const logLevelColors: Record<string, string> = {
  error:   'text-destructive',
  warning: 'text-amber-400',
  info:    'text-primary',
  default: 'text-muted-foreground',
}

type RealtimePayload<T extends { id: string }> = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE'
  new: T
  old: T
}

function mergeRealtimeRows<T extends { id: string }>(
  current: T[],
  payload: RealtimePayload<T>,
  sortFn?: (left: T, right: T) => number,
) {
  if (payload.eventType === 'DELETE') {
    return current.filter(item => item.id !== payload.old.id)
  }

  const next = current.filter(item => item.id !== payload.new.id)
  next.push(payload.new)
  return sortFn ? next.sort(sortFn) : next
}

const sortByCreatedAt = <T extends { created_at: string }>(left: T, right: T) =>
  new Date(left.created_at).getTime() - new Date(right.created_at).getTime()

const sortTasksByOrder = (left: Task, right: Task) => left.order_index - right.order_index

function MissionDetail() {
  const { missionId } = Route.useParams()
  const navigate = useNavigate()
  const { preferences } = useAccessibility()
  const [mission, setMission] = useState<Mission | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [logs, setLogs] = useState<Log[]>([])
  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [pendingApprovals, setPendingApprovals] = useState<Approval[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const consoleEndRef = useRef<HTMLDivElement>(null)

  const loadData = async () => {
    try {
      const [miss, tskList, logList, msgList, artList, appList, agtList] = await Promise.all([
        getMissionById(missionId), getTasksForMission(missionId), getLogs(missionId),
        getAgentMessages(missionId), getArtifactsForMission(missionId), getApprovals(), getAgents()
      ])
      if (miss) {
        setMission(miss); setTasks(tskList); setLogs(logList)
        setMessages(msgList); setArtifacts(artList); setAgents(agtList)
        setPendingApprovals(appList.filter(a => a.mission_id === missionId && a.status === 'pending'))
      }
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    setLoading(true)
    loadData()

    // Subscribe to realtime database updates for this specific mission
    const channel = supabase
      .channel(`mission-${missionId}-realtime`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'missions', filter: `id=eq.${missionId}` },
        payload => {
          const event = payload as unknown as RealtimePayload<Mission>
          if (event.eventType === 'DELETE') {
            setMission(null)
            return
          }

          setMission(event.new)
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `mission_id=eq.${missionId}` },
        payload =>
          setTasks(current =>
            mergeRealtimeRows(current, payload as unknown as RealtimePayload<Task>, sortTasksByOrder),
          ),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'logs', filter: `mission_id=eq.${missionId}` },
        payload =>
          setLogs(current =>
            mergeRealtimeRows(current, payload as unknown as RealtimePayload<Log>, sortByCreatedAt),
          ),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'agent_messages', filter: `mission_id=eq.${missionId}` },
        payload =>
          setMessages(current =>
            mergeRealtimeRows(
              current,
              payload as unknown as RealtimePayload<AgentMessage>,
              sortByCreatedAt,
            ),
          ),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'approvals', filter: `mission_id=eq.${missionId}` },
        payload => {
          const event = payload as unknown as RealtimePayload<Approval>
          setPendingApprovals(current => {
            const next = mergeRealtimeRows(current, event, sortByCreatedAt)
            return next.filter(approval => approval.status === 'pending')
          })
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'artifacts', filter: `mission_id=eq.${missionId}` },
        payload =>
          setArtifacts(current =>
            mergeRealtimeRows(
              current,
              payload as unknown as RealtimePayload<Artifact>,
              sortByCreatedAt,
            ),
          ),
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [missionId])

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({
      behavior: preferences.reduceMotion ? 'auto' : 'smooth',
    })
  }, [logs, preferences.reduceMotion])

  const handleApprove = async (id: string) => { try { await approveApproval(id); await loadData() } catch (e) { console.error(e) } }
  const handleReject  = async (id: string) => { try { await rejectApproval(id);  await loadData() } catch (e) { console.error(e) } }
  const handleAbort   = async () => { try { await updateMission(missionId, { status: 'draft', progress: 0 }); await loadData() } catch (e) { console.error(e) } }
  const handleRun = async () => {
    try {
      await (mission?.status === 'failed' ? restartMission(missionId) : launchMission(missionId))
      await loadData()
    } catch (e) {
      console.error(e)
    }
  }
  const handleDelete  = async () => {
    if (!mission || deleting) return

    const confirmed = window.confirm(
      `Delete mission "${mission.title}"? This removes its tasks, logs, approvals, artifacts, and run history.`,
    )

    if (!confirmed) return

    setDeleting(true)
    try {
      await deleteMission(missionId)
      navigate({ to: '/missions' })
    } catch (e) {
      console.error(e)
      window.alert(e instanceof Error ? e.message : 'Failed to delete mission.')
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6">
          <div className="skeleton h-8 w-72 rounded-lg" />
          <div className="grid grid-cols-3 gap-5">
            <div className="col-span-2 space-y-4">
              <div className="skeleton h-14 rounded-xl" />
              <div className="skeleton h-52 rounded-2xl" />
              <div className="skeleton h-64 rounded-2xl" />
            </div>
            <div className="space-y-4">
              <div className="skeleton h-72 rounded-2xl" />
              <div className="skeleton h-48 rounded-2xl" />
            </div>
          </div>
        </div>
      </AppShell>
    )
  }

  if (!mission) {
    return (
      <AppShell>
        <div className="flex flex-col items-center justify-center gap-4 py-24 text-muted-foreground">
          <ShieldAlert size={32} className="opacity-30" />
          <p className="text-sm">Mission not found.</p>
          <Link to="/missions" className="text-xs text-primary hover:underline">Back to missions</Link>
        </div>
      </AppShell>
    )
  }

  const activeApproval = pendingApprovals[0]

  return (
    <AppShell>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              to="/missions"
              className="btn-tactile p-2 bg-muted border border-border rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
              style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
            >
              <ArrowLeft size={15} />
            </Link>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-bold text-foreground tracking-tight">{mission.title}</h1>
                <span className={`text-[9px] uppercase font-mono px-2 py-0.5 rounded border ${statusStyles[mission.status] ?? ''}`}>
                  {mission.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-mono">{mission.goal}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="btn-tactile flex items-center gap-1.5 h-9 px-4 bg-destructive/8 border border-destructive/20 rounded-xl text-xs font-semibold text-destructive hover:bg-destructive/14 transition-colors disabled:opacity-50"
            >
              <Trash2 size={12} /> {deleting ? 'Deleting…' : 'Delete'}
            </button>
            {mission.status === 'running' && (
              <button
                onClick={handleAbort}
                className="btn-tactile flex items-center gap-1.5 h-9 px-4 bg-muted border border-border rounded-xl text-xs font-semibold text-destructive hover:bg-muted/80 transition-colors"
              >
                <Pause size={12} /> Pause
              </button>
            )}
            {(mission.status === 'draft' || mission.status === 'failed') && (
              <button
                onClick={handleRun}
                className={`btn-tactile flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold hover:opacity-90 ${
                  mission.status === 'failed'
                    ? 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
                    : 'bg-primary text-primary-foreground'
                }`}
                style={{ transition: `opacity var(--duration-fast) ease` }}
              >
                {mission.status === 'failed' ? <RotateCcw size={12} /> : <Play size={12} />}
                {mission.status === 'failed' ? 'Resume' : 'Launch'}
              </button>
            )}
            {mission.status === 'failed' && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/8 border border-amber-500/20 rounded-lg text-xs text-amber-400 font-mono">
                <RotateCcw size={13} />
                Resume starts from the last successful task
              </div>
            )}
            {mission.status === 'needs_approval' && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/8 border border-amber-500/20 rounded-lg text-xs text-amber-400 font-mono">
                <ShieldAlert size={13} />
                Awaiting approval below
              </div>
            )}
          </div>
        </div>

        {/* Approval panel */}
        {mission.status === 'needs_approval' && activeApproval && (
          <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
                <ShieldAlert size={14} />
                Interactive Permission Required
              </div>
              <h3 className="text-base font-bold text-foreground">{activeApproval.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed font-mono">{activeApproval.rationale}</p>
              {activeApproval.requested_commands && activeApproval.requested_commands.length > 0 && (
                <div className="bg-background border border-border rounded-xl p-3 space-y-1">
                  <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5">
                    Terminal commands
                  </p>
                  {activeApproval.requested_commands.map((cmd, i) => (
                    <code key={i} className="block text-[11px] text-amber-400 font-mono">{cmd}</code>
                  ))}
                </div>
              )}
            </div>
            <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-4">
              <div>
                <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium">
                  Risk score
                </p>
                <div className="flex justify-between items-center mt-1">
                  <span className="text-sm font-bold text-foreground uppercase">{activeApproval.risk_level}</span>
                  <span className="text-lg font-bold font-mono text-amber-400">{activeApproval.risk_score}/100</span>
                </div>
                <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden mt-2">
                  <div className="bg-amber-400 h-full rounded-full" style={{ width: `${activeApproval.risk_score}%` }} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleApprove(activeApproval.id)}
                  className="btn-tactile flex items-center justify-center gap-1.5 h-9 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Check size={12} /> Approve
                </button>
                <button
                  onClick={() => handleReject(activeApproval.id)}
                  className="btn-tactile flex items-center justify-center gap-1.5 h-9 bg-destructive/10 border border-destructive/20 text-destructive hover:bg-destructive/20 rounded-lg text-xs font-semibold transition-colors"
                >
                  <X size={12} /> Reject
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main content */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Left: progress + tasks + terminal */}
          <div className="xl:col-span-2 space-y-5">
            {/* Progress bar */}
            <div className="bg-card border border-border rounded-2xl px-5 py-4"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="flex justify-between items-center text-[10px] font-mono text-muted-foreground mb-2">
                <span className="uppercase tracking-widest">Compilation progress</span>
                <span>{mission.progress}%</span>
              </div>
              <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    mission.status === 'completed' ? 'bg-emerald-400'
                    : mission.status === 'needs_approval' ? 'bg-amber-400'
                    : 'bg-primary'
                  }`}
                  style={{ width: `${mission.progress}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                />
              </div>
            </div>

            {/* Task checklist */}
            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="px-5 py-4 border-b border-border/50">
                <h3 className="text-sm font-semibold text-foreground">Execution Checklist</h3>
              </div>
              <div className="divide-y divide-border/40">
                {tasks.map((t, idx) => {
                  const matchedAgent = agents.find(a => a.id === t.agent_id)
                  const isCompleted = t.status === 'completed'
                  const isRunning   = t.status === 'running'
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center gap-4 px-5 py-3.5 ${isRunning ? 'bg-primary/5' : ''}`}
                      style={{ transition: `background-color var(--duration-fast) ease` }}
                    >
                      {/* Status icon */}
                      <div className="flex-shrink-0">
                        {isCompleted ? (
                          <div className="h-6 w-6 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                            <CheckCircle size={13} className="text-emerald-400" />
                          </div>
                        ) : isRunning ? (
                          <div className="h-6 w-6 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center">
                            <Loader2 size={13} className="text-primary animate-spin" />
                          </div>
                        ) : (
                          <div className="h-6 w-6 rounded-full bg-muted border border-border flex items-center justify-center text-[9px] font-bold font-mono text-muted-foreground">
                            {idx + 1}
                          </div>
                        )}
                      </div>

                      {/* Task info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`text-xs font-semibold ${isCompleted ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                            {t.title}
                          </p>
                          {isRunning && t.current_action && (
                            <span className="text-[9px] font-mono text-primary">{t.current_action}</span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5 truncate">
                          {t.description}
                        </p>
                      </div>

                      {matchedAgent && (
                        <span className="hidden sm:block text-[9px] uppercase font-mono px-2 py-0.5 bg-muted border border-border rounded text-muted-foreground flex-shrink-0">
                          {matchedAgent.name.split(' ')[0]}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Live terminal */}
            <div className="bg-background border border-border rounded-2xl flex flex-col h-[320px] overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.4)' }}>
              <div className="flex items-center justify-between px-5 py-3 bg-muted/30 border-b border-border/60 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <TermIcon size={13} className="text-muted-foreground" />
                  <span className="text-xs font-mono font-semibold text-foreground">Live Output</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                  <span className="text-[9px] font-mono text-emerald-400 uppercase">streaming</span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-1.5">
                {logs.length === 0 ? (
                  <p className="text-muted-foreground/50 italic">Waiting for execution telemetry…</p>
                ) : (
                  logs.map(log => (
                    <div key={log.id} className="flex gap-2 items-start leading-relaxed">
                      <span className="text-[9px] text-muted-foreground/50 flex-shrink-0 select-none">
                        [{new Date(log.created_at).toLocaleTimeString()}]
                      </span>
                      <span className={`text-[9px] font-bold uppercase flex-shrink-0 ${logLevelColors[log.level] ?? logLevelColors.default}`}>
                        [{log.source.split(' ')[0]}]
                      </span>
                      <p className="flex-1 text-foreground/70 break-all">{log.message}</p>
                    </div>
                  ))
                )}
                <div ref={consoleEndRef} />
              </div>
            </div>
          </div>

          {/* Right: agent comms + artifacts */}
          <div className="space-y-5">
            {/* Agent messages */}
            <div className="bg-card border border-border rounded-2xl flex flex-col"
              style={{ minHeight: '360px', boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border/50 flex-shrink-0">
                <MessageSquare size={14} className="text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground">Agent Comms</h3>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-xs text-muted-foreground font-mono italic text-center py-8">
                    Coordinating engines…
                  </p>
                ) : (
                  messages.map(msg => {
                    const agt = agents.find(a => a.id === msg.from_agent_id)
                    const agentName = agt ? agt.name.split(' ')[0] : 'Hermes'
                    const isThought = msg.type === 'thought'
                    return (
                      <div
                        key={msg.id}
                        className={`p-3 rounded-xl border text-xs leading-relaxed ${
                          isThought
                            ? 'bg-muted/30 border-border/30 border-dashed text-muted-foreground font-mono'
                            : 'bg-muted/50 border-border/50 text-foreground/80'
                        }`}
                      >
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-semibold text-foreground text-xs">{agentName}</span>
                          <span className="text-[8px] font-mono uppercase bg-muted border border-border px-1.5 py-0.5 rounded">
                            {isThought ? 'THOUGHT' : 'MSG'}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] break-words leading-relaxed">{msg.content}</p>
                      </div>
                    )
                  })
                )}
              </div>
            </div>

            {/* Artifacts */}
            <div className="bg-card border border-border rounded-2xl flex flex-col"
              style={{ minHeight: '220px', boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="flex items-center gap-2 px-5 py-4 border-b border-border/50 flex-shrink-0">
                <FileCheck2 size={14} className="text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground">Handoff Artifacts</h3>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border/40">
                {artifacts.length === 0 ? (
                  <p className="text-xs text-muted-foreground font-mono italic text-center py-8">
                    No deliverables yet.
                  </p>
                ) : (
                  artifacts.map(art => (
                    <div key={art.id} className="px-5 py-3.5">
                      <div className="flex justify-between items-center mb-1">
                        <p className="text-xs font-semibold text-foreground truncate max-w-[160px]">{art.name}</p>
                        <span className="text-[8px] uppercase font-mono bg-primary/8 border border-primary/15 px-1.5 py-0.5 rounded text-primary">
                          {art.type}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground font-mono truncate">{art.path}</p>
                      {art.content && (
                        <details className="mt-2">
                          <summary className="text-[10px] font-semibold text-primary cursor-pointer select-none">
                            View package
                          </summary>
                          <pre className="mt-1.5 text-[9px] font-mono text-foreground/60 bg-muted border border-border p-2.5 rounded-lg whitespace-pre-wrap max-h-32 overflow-y-auto leading-relaxed">
                            {art.content}
                          </pre>
                        </details>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
