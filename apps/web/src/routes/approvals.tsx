import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { getApprovals, getMissions } from '../lib/supabase/queries'
import { approveApproval, rejectApproval } from '../lib/supabase/mutations'
import { useWorkspace } from '../lib/workspace-context'
import { supabase } from '../lib/supabase/client'
import type { Approval, Mission } from 'shared'
import {
  UserCheck,
  Search,
  ShieldAlert,
  FileCode,
  Terminal,
  Check,
  X,
} from 'lucide-react'

export const Route = createFileRoute('/approvals')({ component: ApprovalsCenter })

const statusBadge: Record<string, string> = {
  pending:  'bg-amber-500/10 border-amber-500/25 text-amber-400',
  approved: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  rejected: 'bg-destructive/10 border-destructive/20 text-destructive',
}

const filterTabs = ['all', 'pending', 'high_risk', 'file_writes', 'terminal'] as const

function ApprovalsCenter() {
  const { activeProject } = useWorkspace()
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedApproval, setSelectedApproval] = useState<Approval | null>(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')

  const loadData = async () => {
    try {
      const projId = activeProject?.id
      const [appList, missList] = await Promise.all([getApprovals(), getMissions(projId)])
      
      // Filter approvals client-side to only missions of this project
      const missionIds = new Set(missList.map(m => m.id))
      const filteredApps = appList.filter(a => !projId || missionIds.has(a.mission_id))

      setApprovals(filteredApps)
      if (filteredApps.length > 0 && (!selectedApproval || !filteredApps.some(a => a.id === selectedApproval.id))) {
        const pending = filteredApps.filter(a => a.status === 'pending')
        setSelectedApproval(pending.length > 0 ? pending[0] : filteredApps[0])
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()

    // Subscribe to realtime database updates
    const channel = supabase
      .channel('approvals-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approvals' }, () => { loadData() })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id])

  const handleApprove = async (id: string) => {
    try {
      await approveApproval(id)
      await loadData()
      if (selectedApproval?.id === id)
        setSelectedApproval(prev => prev ? { ...prev, status: 'approved' } : null)
    } catch (err) { console.error(err) }
  }

  const handleReject = async (id: string) => {
    try {
      await rejectApproval(id)
      await loadData()
      if (selectedApproval?.id === id)
        setSelectedApproval(prev => prev ? { ...prev, status: 'rejected' } : null)
    } catch (err) { console.error(err) }
  }

  const filteredApprovals = approvals.filter(a => {
    const matchesSearch = !search || a.title?.toLowerCase().includes(search.toLowerCase())
    if (filter === 'all')         return matchesSearch
    if (filter === 'pending')     return a.status === 'pending' && matchesSearch
    if (filter === 'high_risk')   return a.risk_level === 'high' && matchesSearch
    if (filter === 'file_writes') return a.requested_permissions?.fileWrite === true && matchesSearch
    if (filter === 'terminal')    return (a.requested_commands?.length ?? 0) > 0 && matchesSearch
    return matchesSearch
  })

  return (
    <AppShell>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Safety
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Interactive Risk Approvals
            </h1>
            <p className="text-sm text-muted-foreground mt-1 max-w-[65ch]">
              Audit and authorize sandbox permissions, file write diffs, terminal commands, and network access requests.
            </p>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/8 border border-amber-500/20 text-amber-400 text-xs font-mono flex-shrink-0">
            <ShieldAlert size={13} />
            <span>{approvals.filter(a => a.status === 'pending').length} pending</span>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
            <input
              type="text"
              placeholder="Search requests…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 bg-muted/50 border border-border rounded-lg text-sm placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
            />
          </div>
          <div className="flex items-center gap-1 bg-muted/40 border border-border/60 rounded-lg p-1">
            {filterTabs.map(f => (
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

        {/* List + Detail layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Approval list */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden"
            style={{ boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.35)' }}>
            {loading ? (
              <div className="space-y-2 p-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="skeleton h-20 rounded-xl" />
                ))}
              </div>
            ) : filteredApprovals.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
                <UserCheck size={24} className="opacity-30" />
                <p className="text-xs font-mono">No approval requests.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {filteredApprovals.map(app => {
                  const isSelected = selectedApproval?.id === app.id
                  return (
                    <button
                      key={app.id}
                      onClick={() => setSelectedApproval(app)}
                      className={[
                        'w-full flex flex-col gap-1.5 p-4 text-left transition-colors border-l-2',
                        isSelected
                          ? 'bg-primary/5 border-l-primary'
                          : 'hover:bg-muted/40 border-l-transparent',
                      ].join(' ')}
                      style={{ transition: `background-color var(--duration-fast) ease` }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground line-clamp-1">{app.title}</p>
                        <span className={`text-[8px] uppercase font-mono px-1.5 py-0.5 rounded border flex-shrink-0 ${statusBadge[app.status] ?? ''}`}>
                          {app.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground font-mono">{app.requesting_agent}</p>
                      <div className="flex justify-between text-[9px] font-mono text-muted-foreground pt-1 border-t border-border/40">
                        <span>Risk: <strong className={app.risk_level === 'high' ? 'text-destructive' : 'text-amber-400'}>{app.risk_score}/100</strong></span>
                        <span>{new Date(app.created_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Detail pane */}
          <div className="lg:col-span-2 bg-card border border-border rounded-2xl flex flex-col"
            style={{ minHeight: '460px', boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.35)' }}>
            {selectedApproval ? (
              <div className="flex flex-col h-full">
                {/* Header */}
                <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-border/50">
                  <div>
                    <span className={`text-[9px] uppercase font-mono px-2 py-0.5 rounded border ${statusBadge[selectedApproval.status] ?? ''}`}>
                      {selectedApproval.status}
                    </span>
                    <h2 className="text-base font-bold text-foreground mt-2 tracking-tight">
                      {selectedApproval.title}
                    </h2>
                    <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                      Requested by {selectedApproval.requesting_agent}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-xl border border-border flex-shrink-0">
                    <ShieldAlert size={14} className={selectedApproval.risk_level === 'high' ? 'text-destructive' : 'text-amber-400'} />
                    <span className="text-sm font-bold font-mono text-foreground">{selectedApproval.risk_score}/100</span>
                  </div>
                </div>

                {/* Scrollable content */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                  {/* Rationale */}
                  <div>
                    <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium mb-2">
                      Authorization rationale
                    </p>
                    <div className="bg-muted/50 border border-border/60 rounded-xl p-4">
                      <p className="text-xs text-foreground/80 leading-relaxed font-mono">
                        {selectedApproval.rationale}
                      </p>
                    </div>
                  </div>

                  {/* File diffs */}
                  {selectedApproval.changed_files && selectedApproval.changed_files.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <FileCode size={13} className="text-muted-foreground" />
                        <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium">
                          File modifications
                        </p>
                      </div>
                      <div className="space-y-2">
                        {selectedApproval.changed_files.map((fileObj, idx) => (
                          <div key={idx} className="bg-background border border-border rounded-xl overflow-hidden">
                            <div className="flex justify-between items-center px-3 py-2 bg-muted/40 border-b border-border/50">
                              <span className="text-[10px] font-mono font-semibold text-foreground/80">{fileObj.file}</span>
                              <span className="text-[9px] font-mono text-emerald-400">+{fileObj.additions} lines</span>
                            </div>
                            {fileObj.content && (
                              <pre className="text-[10px] font-mono text-foreground/70 p-3 overflow-x-auto leading-relaxed">
                                {fileObj.content}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Commands */}
                  {selectedApproval.requested_commands && selectedApproval.requested_commands.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <Terminal size={13} className="text-muted-foreground" />
                        <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium">
                          Terminal commands
                        </p>
                      </div>
                      <div className="bg-background border border-border rounded-xl p-3 space-y-1">
                        {selectedApproval.requested_commands.map((cmd, idx) => (
                          <code key={idx} className="block text-[11px] text-amber-400 font-mono">{cmd}</code>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer actions */}
                <div className="px-6 py-4 border-t border-border/50 flex items-center justify-between flex-shrink-0">
                  <p className="text-[10px] text-muted-foreground font-mono">
                    Safety sandboxing active
                  </p>
                  {selectedApproval.status === 'pending' ? (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleApprove(selectedApproval.id)}
                        className="btn-tactile flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20 text-xs font-semibold transition-colors"
                        style={{ transition: `background-color var(--duration-fast) ease` }}
                      >
                        <Check size={13} />
                        Approve
                      </button>
                      <button
                        onClick={() => handleReject(selectedApproval.id)}
                        className="btn-tactile flex items-center gap-1.5 h-9 px-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive hover:bg-destructive/20 text-xs font-semibold transition-colors"
                        style={{ transition: `background-color var(--duration-fast) ease` }}
                      >
                        <X size={13} />
                        Reject
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs font-mono text-muted-foreground">
                      Decision committed.
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground font-mono italic">
                Select a request from the queue to audit risk factors.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}
