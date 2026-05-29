import { createFileRoute, Link } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { getMissions } from '../lib/supabase/queries'
import { deleteMission, launchMission, restartMission } from '../lib/supabase/mutations'
import type { Mission } from 'shared'
import {
  Search,
  Plus,
  Activity,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react'

export const Route = createFileRoute('/missions/')({ component: MissionsIndex })

const statusStyles: Record<string, string> = {
  running:        'bg-blue-500/10 border-blue-500/20 text-blue-400',
  completed:      'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  needs_approval: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
  draft:          'bg-border/60 border-border text-muted-foreground',
  planned:        'bg-card border-border text-muted-foreground',
  failed:         'bg-destructive/10 border-destructive/20 text-destructive',
}

const filterTabs = ['all', 'draft', 'running', 'needs_approval', 'completed', 'failed'] as const

function MissionsIndex() {
  const [missions, setMissions] = useState<Mission[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState<string>('')
  const [deletingMissionId, setDeletingMissionId] = useState<string | null>(null)

  const loadData = async () => {
    try {
      const missList = await getMissions()
      setMissions(missList)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 4000)
    return () => clearInterval(interval)
  }, [])

  const handleLaunch = async (e: React.MouseEvent, missionId: string) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      await launchMission(missionId)
      loadData()
    } catch (err) {
      console.error(err)
    }
  }

  const handleRestart = async (e: React.MouseEvent, missionId: string) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      await restartMission(missionId)
      loadData()
    } catch (err) {
      console.error(err)
    }
  }

  const handleDelete = async (e: React.MouseEvent, mission: Mission) => {
    e.preventDefault()
    e.stopPropagation()

    const confirmed = window.confirm(
      `Delete mission "${mission.title}"? This removes its tasks, logs, approvals, artifacts, and run history.`,
    )

    if (!confirmed) return

    setDeletingMissionId(mission.id)
    try {
      await deleteMission(mission.id)
      await loadData()
    } catch (err) {
      console.error(err)
      window.alert(err instanceof Error ? err.message : 'Failed to delete mission.')
    } finally {
      setDeletingMissionId(current => (current === mission.id ? null : current))
    }
  }

  const filteredMissions = missions.filter(m => {
    const matchesSearch =
      m.title.toLowerCase().includes(search.toLowerCase()) ||
      m.goal.toLowerCase().includes(search.toLowerCase())
    if (filter === 'all') return matchesSearch
    return m.status === filter && matchesSearch
  })

  return (
    <AppShell>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Operations
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              AI Coordinator Missions
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Assemble complex goal scopes and launch agent execution flows.
            </p>
          </div>
          <Link
            to="/missions/new"
            className="btn-tactile flex items-center gap-2 px-4 h-10 bg-primary text-primary-foreground rounded-xl text-sm font-semibold whitespace-nowrap flex-shrink-0 hover:opacity-90"
            style={{ transition: `opacity var(--duration-fast) ease` }}
          >
            <Plus size={15} />
            New Mission
          </Link>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Search */}
          <div className="relative lg:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
            <input
              type="text"
              placeholder="Search missions…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 bg-muted/50 border border-border rounded-lg text-sm placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
              style={{ transition: `border-color var(--duration-fast) ease` }}
            />
          </div>

          {/* Segmented filter tabs */}
          <div className="flex items-center gap-1 bg-muted/40 border border-border/60 rounded-lg p-1">
            {filterTabs.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={[
                  'btn-tactile h-7 px-3 rounded-md text-xs font-medium font-mono transition-colors',
                  filter === f
                    ? 'bg-card text-foreground border border-border shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ].join(' ')}
                style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="skeleton h-[200px] rounded-2xl" />
            ))}
          </div>
        ) : filteredMissions.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-muted-foreground">
            <div className="h-12 w-12 rounded-2xl bg-muted border border-border flex items-center justify-center">
              <Activity size={22} className="opacity-40" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-foreground/70">No missions found</p>
              <p className="text-xs text-muted-foreground mt-1">Try a different filter or create a new one.</p>
            </div>
            <Link
              to="/missions/new"
              className="btn-tactile mt-1 text-xs text-primary hover:underline font-medium"
            >
              Create mission
            </Link>
          </div>
        ) : (
          // Asymmetric zig-zag 2-col layout — not fixed height, let content breathe
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredMissions.map((m, i) => (
              <div
                key={m.id}
                className="cascade-item bg-card border border-border rounded-2xl p-5 hover:border-border/80 flex flex-col gap-4 group"
                style={{
                  '--i': i % 4,
                  boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)',
                  transition: `border-color var(--duration-fast) ease`,
                } as React.CSSProperties}
              >
                {/* Top: title + status */}
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors leading-snug"
                    style={{ transition: `color var(--duration-fast) ease` }}>
                    {m.title}
                  </h3>
                  <span className={`text-[9px] uppercase font-mono px-2 py-0.5 rounded border flex-shrink-0 ${statusStyles[m.status] ?? ''}`}>
                    {m.status.replace('_', ' ')}
                  </span>
                </div>

                {/* Goal */}
                <p className="text-[11px] text-muted-foreground font-mono leading-relaxed line-clamp-2">
                  {m.goal}
                </p>

                {/* Progress */}
                <div>
                  <div className="flex justify-between text-[9px] text-muted-foreground font-mono mb-1.5">
                    <span>Compilation</span>
                    <span>{m.progress}%</span>
                  </div>
                  <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        m.status === 'completed' ? 'bg-emerald-400'
                        : m.status === 'failed'   ? 'bg-destructive'
                        : m.status === 'needs_approval' ? 'bg-amber-400'
                        : 'bg-primary'
                      }`}
                      style={{ width: `${m.progress}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                    />
                  </div>
                </div>

                {/* Footer: metadata + actions */}
                <div className="flex items-center justify-between pt-2 border-t border-border/40">
                  <div className="flex items-center gap-4 text-[10px] text-muted-foreground font-mono">
                    <span>Est. <strong className="text-foreground/70">${m.estimated_cost}</strong></span>
                    <span>Priority: <strong className="text-foreground/70 capitalize">{m.priority}</strong></span>
                  </div>

                  <div className="flex items-center gap-2">
                    {m.status === 'draft' && (
                      <button
                        onClick={(e) => handleLaunch(e, m.id)}
                        className="btn-tactile flex items-center gap-1 h-7 px-3 rounded-lg bg-primary/10 border border-primary/20 text-[10px] font-semibold text-primary hover:bg-primary/20 transition-colors"
                        style={{ transition: `background-color var(--duration-fast) ease` }}
                      >
                        <Play size={9} />
                        Launch
                      </button>
                    )}
                    {m.status === 'failed' && (
                      <button
                        onClick={(e) => handleRestart(e, m.id)}
                        className="btn-tactile flex items-center gap-1 h-7 px-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] font-semibold text-amber-400 hover:bg-amber-500/20 transition-colors"
                        style={{ transition: `background-color var(--duration-fast) ease` }}
                      >
                        <RotateCcw size={9} />
                        Resume
                      </button>
                    )}
                    <button
                      onClick={(e) => handleDelete(e, m)}
                      disabled={deletingMissionId === m.id}
                      className="btn-tactile flex items-center gap-1 h-7 px-3 rounded-lg bg-destructive/8 border border-destructive/20 text-[10px] font-semibold text-destructive hover:bg-destructive/14 transition-colors disabled:opacity-50"
                      style={{ transition: `background-color var(--duration-fast) ease` }}
                    >
                      <Trash2 size={9} />
                      {deletingMissionId === m.id ? 'Deleting…' : 'Delete'}
                    </button>
                    <Link
                      to="/missions/$missionId"
                      params={{ missionId: m.id }}
                      className="btn-tactile h-7 px-3 rounded-lg border border-border bg-muted/60 text-[10px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                      style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
                    >
                      Details
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
