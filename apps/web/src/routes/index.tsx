import { createFileRoute, Link } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'
import AppShell from '../components/AppShell'
import {
  getMissions,
  getAgents,
  getApprovals,
  getMemories,
  getUsageAnalytics,
  getLogs
} from '../lib/supabase/queries'
import { calculateAnalytics } from '../lib/analytics'
import { useWorkspace } from '../lib/workspace-context'
import { supabase } from '../lib/supabase/client'
import type { Mission, Agent, Approval, Memory, UsageEvent, Log } from 'shared'
import {
  Activity,
  UserCheck,
  Brain,
  TrendingUp,
  ChevronRight,
  FileText,
  Workflow,
  Zap,
} from 'lucide-react'

// ─── Skeleton ──────────────────────────────────────────────────────────────
function SkeletonDashboard() {
  return (
    <AppShell>
      <div className="space-y-8">
        {/* Header skeleton */}
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="skeleton h-7 w-64 rounded-lg" />
            <div className="skeleton h-4 w-80 rounded-md" />
          </div>
          <div className="skeleton h-10 w-36 rounded-xl" />
        </div>

        {/* Bento skeleton */}
        <div className="grid grid-cols-3 gap-5">
          <div className="col-span-2 skeleton h-40 rounded-2xl" />
          <div className="space-y-3">
            <div className="skeleton h-[74px] rounded-xl" />
            <div className="skeleton h-[74px] rounded-xl" />
          </div>
        </div>

        {/* Middle row skeleton */}
        <div className="grid grid-cols-3 gap-5">
          <div className="col-span-2 skeleton h-[380px] rounded-2xl" />
          <div className="skeleton h-[380px] rounded-2xl" />
        </div>

        {/* Bottom skeleton */}
        <div className="grid grid-cols-3 gap-5">
          <div className="skeleton h-52 rounded-2xl" />
          <div className="skeleton h-52 rounded-2xl" />
          <div className="skeleton h-52 rounded-2xl" />
        </div>
      </div>
    </AppShell>
  )
}

// ─── Sparkline Chart ───────────────────────────────────────────────────────
function SparkLine({ trends }: { trends: Array<{ date: string; cost: number }> }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const W = 300
  const H = 60
  const PAD = { top: 8, right: 8, bottom: 4, left: 4 }
  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom

  if (trends.length === 0) {
    return (
      <div className="flex h-[60px] items-center justify-center rounded-md border border-dashed border-border/60 bg-muted/20 text-[10px] font-mono text-muted-foreground">
        No cost data yet
      </div>
    )
  }

  const max = Math.max(...trends.map(t => t.cost), 0.01)
  const min = Math.min(...trends.map(t => t.cost), 0)
  const range = max - min || 0.01

  const pts = trends.map((t, i) => ({
    x: PAD.left + (i / Math.max(trends.length - 1, 1)) * innerW,
    y: PAD.top + (1 - (t.cost - min) / range) * innerH,
    ...t,
  }))

  const polyline = pts.map(p => `${p.x},${p.y}`).join(' ')
  const areaPath = [
    `M${pts[0].x},${H - PAD.bottom}`,
    ...pts.map(p => `L${p.x},${p.y}`),
    `L${pts[pts.length - 1].x},${H - PAD.bottom}`,
    'Z',
  ].join(' ')

  const gradId = 'sparkGrad'

  return (
    <div className="relative w-full" style={{ height: `${H}px` }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="oklch(0.65 0.22 15)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="oklch(0.65 0.22 15)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Area fill */}
        <path d={areaPath} fill={`url(#${gradId})`} />

        {/* Line */}
        <polyline
          points={polyline}
          fill="none"
          stroke="oklch(0.65 0.22 15)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Dots + hover zones */}
        {pts.map((p, i) => (
          <g key={i}>
            {/* Invisible wide hit area */}
            <rect
              x={p.x - (innerW / Math.max(pts.length - 1, 1)) / 2}
              y={0}
              width={innerW / Math.max(pts.length - 1, 1)}
              height={H}
              fill="transparent"
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              style={{ cursor: 'crosshair' }}
            />
            {/* Outer glow ring on hover */}
            {hovered === i && (
              <circle cx={p.x} cy={p.y} r={5} fill="oklch(0.65 0.22 15)" opacity={0.2} />
            )}
            {/* Dot */}
            <circle
              cx={p.x}
              cy={p.y}
              r={hovered === i ? 3 : 2}
              fill={hovered === i ? 'oklch(0.65 0.22 15)' : 'oklch(0.65 0.22 15 / 0.7)'}
              stroke="oklch(0.145 0.006 20)"
              strokeWidth="1"
              style={{ transition: 'r 150ms ease' }}
            />
          </g>
        ))}
      </svg>

      {/* Tooltip */}
      {hovered !== null && (
        <div
          className="absolute bottom-full mb-2 text-[9px] font-mono bg-popover border border-border text-foreground px-2 py-1 rounded pointer-events-none whitespace-nowrap z-20"
          style={{
            left: `${(pts[hovered].x / W) * 100}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <span className="text-muted-foreground">{pts[hovered].date}</span>
          {' · '}
          <span className="text-primary font-bold">${pts[hovered].cost.toFixed(2)}</span>
        </div>
      )}
    </div>
  )
}

// ─── Status Badge ──────────────────────────────────────────────────────────
const statusStyles: Record<string, string> = {
  running:        'bg-blue-500/10 border-blue-500/20 text-blue-400',
  completed:      'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  needs_approval: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
  draft:          'bg-border/60 border-border text-muted-foreground',
  failed:         'bg-destructive/10 border-destructive/20 text-destructive',
}

export const Route = createFileRoute('/')({ component: CommandCenter })

function CommandCenter() {
  const { activeProject } = useWorkspace()
  const [loading, setLoading] = useState(true)
  const [missions, setMissions] = useState<Mission[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [memories, setMemories] = useState<Memory[]>([])
  const [usage, setUsage] = useState<UsageEvent[]>([])
  const [logs, setLogs] = useState<Log[]>([])

  const loadData = async () => {
    try {
      const projId = activeProject?.id
      const [missList, agentList, appList, memList, usageList, logList] = await Promise.all([
        getMissions(projId),
        getAgents(),
        getApprovals(),
        getMemories(projId),
        getUsageAnalytics(),
        getLogs()
      ])

      // Filter approvals, usage, and logs client-side to the current project scope
      const missionIds = new Set(missList.map(m => m.id))
      const filteredApps = appList.filter(a => missionIds.has(a.mission_id))
      const filteredUsage = projId
        ? usageList.filter(u =>
            u.project_id === projId ||
            (u.mission_id ? missionIds.has(u.mission_id) : false),
          )
        : usageList
      const filteredLogs = logList.filter(l => !l.mission_id || missionIds.has(l.mission_id))

      setMissions(missList)
      setAgents(agentList)
      setApprovals(filteredApps)
      setMemories(memList)
      setUsage(filteredUsage)
      setLogs(filteredLogs)
    } catch (err) {
      console.error('Failed to load dashboard data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()

    // Subscribe to realtime database updates
    const channel = supabase
      .channel('dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missions' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approvals' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memories' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'usage_events' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logs' }, () => { loadData() })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id])

  if (loading) return <SkeletonDashboard />

  const activeMissions   = missions.filter(m => m.status === 'running' || m.status === 'needs_approval')
  const runningAgents    = agents.filter(a => a.status === 'running' || a.status === 'idle')
  const pendingApprovals = approvals.filter(a => a.status === 'pending')
  const analytics        = calculateAnalytics(usage, agents)

  // Sort logs by created_at descending and get top 10
  const sortedLogs = [...logs].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

  // Format relative time helper
  const formatRelativeTime = (dateStr: string) => {
    const diffMs = Date.now() - new Date(dateStr).getTime()
    const diffMins = Math.floor(diffMs / 60000)
    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    const diffHours = Math.floor(diffMins / 60)
    if (diffHours < 24) return `${diffHours}h ago`
    return new Date(dateStr).toLocaleDateString()
  }

  const recentActivities = sortedLogs.slice(0, 10).map(l => ({
    source: l.source,
    text: l.message,
    time: formatRelativeTime(l.created_at),
    type: l.level
  }))

  const getAgentInitials = (source: string) => {
    return source.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase()
  }

  return (
    <AppShell>
      <div className="space-y-7">

        {/* ── Page header ──────────────────────────────────────────── */}
        <div
          className="cascade-item flex flex-col sm:flex-row sm:items-end justify-between gap-4"
          style={{ '--i': 0 } as React.CSSProperties}
        >
          <div>
            <p className="text-[11px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Mission Control
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Developer Command Center
            </h1>
            <p className="text-sm text-muted-foreground mt-1 max-w-[65ch]">
              Real-time workspace coordination and safety monitors for autonomous AI coding agents.
            </p>
          </div>
          <Link
            to="/missions/new"
            className="btn-tactile flex items-center gap-2 px-4 h-10 bg-primary text-primary-foreground text-sm font-semibold rounded-xl whitespace-nowrap flex-shrink-0 hover:opacity-90"
            style={{ transition: `opacity var(--duration-fast) ease` }}
          >
            <Workflow size={15} />
            Launch Mission
          </Link>
        </div>

        {/* ── Bento KPI Row ─────────────────────────────────────────── */}
        {/* Left: large "Live Pulse" panel | Right: stacked compact metrics */}
        <div
          className="cascade-item grid gap-4"
          style={{ '--i': 1, gridTemplateColumns: '2fr 1fr' } as React.CSSProperties}
        >
          {/* Large pulse card */}
          <div className="bg-card border border-border rounded-2xl p-6 flex flex-col justify-between"
            style={{ boxShadow: '0 8px 32px -8px oklch(0 0 0 / 0.35)' }}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-widest text-muted-foreground font-medium">
                  Active Missions
                </p>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-5xl font-bold tracking-tighter text-foreground">
                    {activeMissions.length}
                  </span>
                  <span className="text-sm text-muted-foreground font-mono">
                    / {missions.length} total
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {missions.filter(m => m.status === 'completed').length} completed this session
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/15 flex items-center justify-center">
                <Activity size={18} className="text-primary" />
              </div>
            </div>

            {/* Mini spark chart */}
            <div className="mt-4 pt-4 border-t border-border/50">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-2">
                Daily cost trend
              </p>
              <SparkLine trends={analytics.dailyTrends} />
            </div>
          </div>

          {/* Right: compact stacked metrics using divide-y, no card boxes */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden"
            style={{ boxShadow: '0 8px 32px -8px oklch(0 0 0 / 0.35)' }}>
            {/* Metric 1: Agents */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border/50">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                  Active Agents
                </p>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {runningAgents.length}
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Healthy
              </div>
            </div>

            {/* Metric 2: Approvals */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border/50">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                  Pending Approvals
                </p>
                <p className={`text-2xl font-bold tracking-tight mt-1 ${pendingApprovals.length > 0 ? 'text-amber-400' : 'text-foreground'}`}>
                  {pendingApprovals.length}
                </p>
              </div>
              <UserCheck size={16} className="text-muted-foreground" />
            </div>

            {/* Metric 3: Cost */}
            <div className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                  Accumulated Cost
                </p>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1 font-mono">
                  ${analytics.estimatedCost}
                </p>
              </div>
              <TrendingUp size={16} className="text-muted-foreground" />
            </div>
          </div>
        </div>

        {/* ── Middle Row ────────────────────────────────────────────── */}
        <div
          className="cascade-item grid grid-cols-1 xl:grid-cols-3 gap-5"
          style={{ '--i': 2 } as React.CSSProperties}
        >
          {/* Active Coordinator Queue */}
          <div className="xl:col-span-2 bg-card border border-border rounded-2xl flex flex-col"
            style={{ minHeight: '360px', boxShadow: '0 8px 32px -8px oklch(0 0 0 / 0.35)' }}>
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-border/50 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <h2 className="text-sm font-semibold text-foreground">
                  Coordinator Queue
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                  {missions.length} loaded
                </span>
              </div>
              <Link
                to="/missions"
                className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
                style={{ transition: `color var(--duration-fast) ease` }}
              >
                Manage <ChevronRight size={13} />
              </Link>
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-2">
              {missions.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <Workflow size={28} className="opacity-30" />
                  <p className="text-sm">No missions running.</p>
                  <Link to="/missions/new" className="text-xs text-primary hover:underline">
                    Create your first mission
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-border/40">
                  {missions.slice(0, 5).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center gap-4 px-4 py-3.5 hover:bg-accent/30 rounded-xl transition-colors first:rounded-t-xl last:rounded-b-xl"
                      style={{ transition: `background-color var(--duration-fast) ease` }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-0.5">
                          <Link
                            to="/missions/$missionId"
                            params={{ missionId: m.id }}
                            className="text-sm font-medium text-foreground hover:text-primary truncate transition-colors"
                            style={{ transition: `color var(--duration-fast) ease` }}
                          >
                            {m.title}
                          </Link>
                          <span className={`text-[9px] uppercase font-mono px-1.5 py-0.5 rounded border flex-shrink-0 ${statusStyles[m.status] ?? ''}`}>
                            {m.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono truncate max-w-[400px]">
                          {m.goal}
                        </p>
                      </div>

                      <div className="hidden sm:flex items-center gap-4 flex-shrink-0">
                        <div className="w-24">
                          <div className="flex justify-between text-[9px] text-muted-foreground font-mono mb-1">
                            <span>Progress</span>
                            <span>{m.progress}%</span>
                          </div>
                          <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                m.status === 'completed' ? 'bg-emerald-400'
                                : m.status === 'needs_approval' ? 'bg-amber-400'
                                : 'bg-primary'
                              }`}
                              style={{ width: `${m.progress}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                            />
                          </div>
                        </div>
                        <Link
                          to="/missions/$missionId"
                          params={{ missionId: m.id }}
                          className="btn-tactile h-7 px-3 rounded-lg border border-border bg-muted/60 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                          style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Agent Activity Stream */}
          <div className="bg-card border border-border rounded-2xl flex flex-col"
            style={{ minHeight: '360px', boxShadow: '0 8px 32px -8px oklch(0 0 0 / 0.35)' }}>
            <div className="flex items-center gap-2.5 px-5 pt-5 pb-4 border-b border-border/50 flex-shrink-0">
              <h2 className="text-sm font-semibold text-foreground">Live Activity</h2>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
              {recentActivities.map((act, i) => (
                <div
                  key={i}
                  className="flex gap-3 p-3 rounded-xl bg-muted/40 border border-border/30"
                >
                  <div className="h-7 w-7 rounded-lg bg-primary/8 border border-primary/15 flex items-center justify-center text-[9px] font-bold text-primary flex-shrink-0 font-mono">
                    {getAgentInitials(act.source)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-xs font-semibold text-foreground truncate">{act.source}</span>
                      <span className="text-[9px] text-muted-foreground font-mono flex-shrink-0">{act.time}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground font-mono leading-relaxed">{act.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Bottom Row ────────────────────────────────────────────── */}
        <div
          className="cascade-item grid grid-cols-1 md:grid-cols-3 gap-5"
          style={{ '--i': 3 } as React.CSSProperties}
        >
          {/* Cost Analytics */}
          <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-4"
            style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
            <div>
              <h3 className="text-xs font-semibold text-foreground">Daily Cost Analytics</h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Operational cost trend</p>
            </div>
            <div className="flex-1">
              <SparkLine trends={analytics.dailyTrends} />
            </div>
            <div className="flex justify-between items-center text-[10px] text-muted-foreground pt-2 border-t border-border/40">
              <span>Avg per day</span>
              <span className="font-mono text-foreground/70">54 calls</span>
            </div>
          </div>

          {/* Recent Artifacts */}
          <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-3"
            style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
            <div className="flex items-center gap-2 flex-shrink-0">
              <FileText size={14} className="text-muted-foreground" />
              <h3 className="text-xs font-semibold text-foreground">Recent Artifacts</h3>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {missions.some(m => m.status === 'completed') ? (
                missions.filter(m => m.status === 'completed').slice(0, 3).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-3 p-2.5 rounded-lg border border-border/40 hover:bg-muted/40 transition-colors"
                    style={{ transition: `background-color var(--duration-fast) ease` }}
                  >
                    <div className="h-7 w-7 rounded-lg bg-emerald-500/10 border border-emerald-500/15 flex items-center justify-center flex-shrink-0">
                      <FileText size={12} className="text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-foreground truncate">Release: {m.title}</p>
                      <p className="text-[9px] text-muted-foreground font-mono mt-0.5">Delivered on complete</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground font-mono py-8">
                  No deliverables yet.
                </div>
              )}
            </div>
          </div>

          {/* Memory Highlights */}
          <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-3"
            style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Brain size={14} className="text-muted-foreground" />
              <h3 className="text-xs font-semibold text-foreground">Memory Highlights</h3>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {memories.length === 0 ? (
                <div className="flex items-center justify-center text-xs text-muted-foreground font-mono py-8">
                  Memory store empty.
                </div>
              ) : (
                memories.slice(0, 3).map((mem) => (
                  <div
                    key={mem.id}
                    className="p-2.5 rounded-lg border border-border/40 space-y-1"
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-xs font-medium text-foreground truncate">{mem.title}</span>
                      <span className="text-[8px] uppercase px-1.5 py-0.5 bg-primary/8 text-primary rounded font-mono border border-primary/15 flex-shrink-0">
                        {mem.source}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground font-mono line-clamp-2 leading-relaxed">
                      {mem.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Footer integrations strip ─────────────────────────────── */}
        <footer
          className="cascade-item pt-4 border-t border-border/30 flex flex-wrap gap-x-6 gap-y-1.5 text-[10px] font-mono text-muted-foreground justify-between items-center"
          style={{ '--i': 4 } as React.CSSProperties}
        >
          <div className="flex items-center gap-5 flex-wrap">
            <span>Integrations:</span>
            <span className="text-primary">Hermes Orchestrator</span>
            <span className="text-foreground/60">Antigravity CLI</span>
            <span className="text-foreground/60">Codex CLI</span>
            <span className="text-muted-foreground">Logseq Graph</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>System nominal</span>
          </div>
        </footer>
      </div>
    </AppShell>
  )
}
