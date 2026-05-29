import React, { useState, useEffect } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import {
  Terminal,
  Activity,
  UserCheck,
  Brain,
  Network,
  Cpu,
  BarChart3,
  Sliders,
  FolderOpen,
  Search,
  Bell,
  FolderDot,
  Zap,
  ChevronDown,
  Plus,
} from 'lucide-react'
import { useWorkspace } from '../lib/workspace-context'
import { createProject } from '../lib/supabase/mutations'
import { supabase } from '../lib/supabase/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { calculateAnalytics, buildBudgetSummary } from '../lib/analytics'
import { getMissions, getUsageAnalytics } from '../lib/supabase/queries'

const WORKER_URL = 'http://localhost:8787'

const navItems = [
  { name: 'Home', path: '/', icon: Cpu },
  { name: 'Missions', path: '/missions', icon: Activity },
  { name: 'Agents', path: '/agents', icon: Terminal },
  { name: 'Context Builder', path: '/context-builder', icon: FolderOpen },
  { name: 'Graph', path: '/graph', icon: Network },
  { name: 'Memory', path: '/memory', icon: Brain },
  { name: 'Usage', path: '/usage', icon: BarChart3 },
  { name: 'Approvals', path: '/approvals', icon: UserCheck },
  { name: 'Settings', path: '/settings', icon: Sliders },
]

export default function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const currentPath = location.pathname

  const [workerConnected, setWorkerConnected] = useState<boolean | null>(null)
  const [notifCount] = useState(2)
  const [budgetSummary, setBudgetSummary] = useState<ReturnType<typeof buildBudgetSummary> | null>(null)

  const { activeProject, projects, setActiveProjectId } = useWorkspace()
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [newProjName, setNewProjName] = useState('')
  const [newProjDesc, setNewProjDesc] = useState('')
  const [newProjPath, setNewProjPath] = useState('')
  const [newProjGit, setNewProjGit] = useState('')
  const [isPickingDirectory, setIsPickingDirectory] = useState(false)
  const [createWorkspaceError, setCreateWorkspaceError] = useState('')

  const resetCreateWorkspaceForm = () => {
    setNewProjName('')
    setNewProjDesc('')
    setNewProjPath('')
    setNewProjGit('')
    setCreateWorkspaceError('')
    setIsPickingDirectory(false)
  }

  const handleCreateModalChange = (open: boolean) => {
    setIsCreateModalOpen(open)
    if (!open) {
      resetCreateWorkspaceForm()
    }
  }

  const pickProjectDirectory = async () => {
    setCreateWorkspaceError('')
    setIsPickingDirectory(true)

    try {
      const res = await fetch(`${WORKER_URL}/system/pick-directory`, {
        method: 'POST',
      })
      const payload = (await res.json()) as {
        cancelled?: boolean
        path?: string
        error?: string
      }

      if (!res.ok) {
        throw new Error(payload.error || 'Unable to open the folder picker.')
      }

      if (payload.cancelled || !payload.path) {
        return
      }

      setNewProjPath(payload.path)
      if (!newProjName.trim()) {
        const inferredName = payload.path.split(/[\\/]/).filter(Boolean).at(-1)
        if (inferredName) {
          setNewProjName(inferredName)
        }
      }
    } catch (err) {
      setCreateWorkspaceError(err instanceof Error ? err.message : 'Unable to open the folder picker.')
    } finally {
      setIsPickingDirectory(false)
    }
  }

  const handleCreateWorkspace = async () => {
    if (!newProjName.trim() || !newProjPath.trim()) return

    setCreateWorkspaceError('')

    try {
      const created = await createProject({
        name: newProjName.trim(),
        description: newProjDesc.trim() || undefined,
        repo_path: newProjPath.trim(),
        github_url: newProjGit.trim() || undefined,
        status: 'active',
      })
      setActiveProjectId(created.id)
      handleCreateModalChange(false)
    } catch (err) {
      console.error('Failed to create workspace project:', err)
      setCreateWorkspaceError(err instanceof Error ? err.message : 'Failed to create workspace project.')
    }
  }

  useEffect(() => {
    let cancelled = false

    async function loadBudgetSummary() {
      if (!activeProject) {
        setBudgetSummary(null)
        return
      }

      try {
        const [usageList, missionList] = await Promise.all([
          getUsageAnalytics(),
          getMissions(activeProject.id),
        ])
        const missionIds = new Set(missionList.map(mission => mission.id))
        const filteredUsage = usageList.filter(event =>
          event.project_id === activeProject.id ||
          (event.mission_id ? missionIds.has(event.mission_id) : false),
        )
        const analytics = calculateAnalytics(filteredUsage)

        if (!cancelled) {
          setBudgetSummary(buildBudgetSummary(activeProject.limits, analytics))
        }
      } catch (error) {
        console.error('Failed to load budget summary:', error)
        if (!cancelled) {
          setBudgetSummary(null)
        }
      }
    }

    loadBudgetSummary()

    const channel = supabase
      .channel('budget-summary-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'usage_events' }, () => { loadBudgetSummary() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missions' }, () => { loadBudgetSummary() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => { loadBudgetSummary() })
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id, activeProject?.limits])

  useEffect(() => {
    async function checkHealth() {
      try {
        const res = await fetch(`${WORKER_URL}/health`)
        setWorkerConnected(res.ok)
      } catch {
        setWorkerConnected(false)
      }
    }
    checkHealth()
    const interval = setInterval(checkHealth, 5000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">

      {/* ── Sidebar ──────────────────────────────────────────────────── */}
      <aside
        className="w-[220px] flex-shrink-0 flex flex-col border-r border-border/60 bg-sidebar z-20"
        style={{ transition: 'width var(--duration-base) var(--ease-spring)' }}
      >
        {/* Brand */}
        <div className="h-16 flex items-center px-5 border-b border-border/50 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
              <Zap size={15} className="text-primary" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-foreground leading-none block">
                Agentic OS
              </span>
              <span className="text-[10px] text-muted-foreground font-mono mt-0.5 block">
                v2.0 · Orchestrator
              </span>
            </div>
          </div>
        </div>

        {/* Workspace */}
        <div className="px-4 py-3 border-b border-border/40">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 px-1">
            Workspace
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-accent/60 transition-colors text-left focus:outline-none cursor-pointer"
                style={{ transition: `background-color var(--duration-fast) ease` }}>
                <div className="flex items-center gap-2 min-w-0">
                  <FolderDot size={14} className="text-muted-foreground flex-shrink-0" />
                  <span className="text-sm font-medium text-foreground/90 truncate">
                    {activeProject ? activeProject.name : 'Select Project'}
                  </span>
                </div>
                <ChevronDown size={12} className="text-muted-foreground flex-shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-52">
              <DropdownMenuLabel>Switch Workspace</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <div className="max-h-48 overflow-y-auto">
                {projects.map((proj) => (
                  <DropdownMenuItem
                    key={proj.id}
                    onClick={() => setActiveProjectId(proj.id)}
                    className="flex items-center justify-between py-1.5 px-2 cursor-pointer"
                  >
                    <span className="truncate pr-2 text-xs">{proj.name}</span>
                    {activeProject?.id === proj.id && (
                      <span className="h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0" />
                    )}
                  </DropdownMenuItem>
                ))}
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setIsCreateModalOpen(true)}
                className="flex items-center gap-2 text-primary focus:text-primary focus:bg-primary/5 py-2 px-2 cursor-pointer font-medium text-xs"
              >
                <Plus size={14} />
                <span>Add Workspace</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-3 px-2 overflow-y-auto space-y-0.5">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-2 px-2">
            Navigation
          </p>
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = item.path === '/'
              ? currentPath === '/'
              : currentPath.startsWith(item.path)

            return (
              <Link
                key={item.name}
                to={item.path}
                className={[
                  'nav-active-bar flex items-center gap-3 px-3 h-9 rounded-lg text-sm transition-colors',
                  isActive ? 'active' : '',
                  isActive
                    ? 'bg-primary/8 text-foreground font-medium'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                ].join(' ')}
                style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
              >
                <Icon
                  size={15}
                  className={isActive ? 'text-primary' : 'text-muted-foreground'}
                  style={{ transition: `color var(--duration-fast) ease` }}
                />
                <span>{item.name}</span>
              </Link>
            )
          })}
        </nav>

        {/* Token quota */}
        <div className="p-4 border-t border-border/40 flex-shrink-0">
          <div className="flex justify-between text-[10px] text-muted-foreground mb-1.5">
            <span>Usage</span>
            <span className="font-mono text-foreground/70">
              {budgetSummary ? `${budgetSummary.tokenRemainingPercent}% remaining` : 'Loading…'}
            </span>
          </div>
          <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-primary"
              style={{
                width: `${budgetSummary ? budgetSummary.tokenRemainingPercent : 0}%`,
                transition: `width var(--duration-slow) var(--ease-out-quart)`,
              }}
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono text-muted-foreground">
            <div className="flex justify-between gap-2">
              <span>Used</span>
              <span className="text-foreground/70">
                {budgetSummary ? budgetSummary.tokenUsage.toLocaleString() : '--'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Limit</span>
              <span className="text-foreground/70">
                {budgetSummary ? budgetSummary.tokenLimit.toLocaleString() : '--'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Spend</span>
              <span className="text-foreground/70">
                {budgetSummary ? `$${budgetSummary.spendUsage.toFixed(2)}` : '--'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Cap</span>
              <span className="text-foreground/70">
                {budgetSummary ? `$${budgetSummary.spendLimit.toFixed(2)}` : '--'}
              </span>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1.5">
            {budgetSummary
              ? `${budgetSummary.spendRemainingPercent}% spend remaining`
              : 'Budget summary loads from active project limits.'}
          </p>
        </div>
      </aside>

      {/* ── Main Area ────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        {/* Topbar */}
        <header className="h-16 flex items-center justify-between px-6 border-b border-border/50 bg-background/80 backdrop-blur-md z-10 flex-shrink-0">

          {/* Search */}
          <div className="relative w-[320px]">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              size={14}
            />
            <input
              type="text"
              placeholder="Search missions, agents, memory…"
              className="w-full h-9 pl-9 pr-12 bg-muted/50 border border-border rounded-lg text-sm placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
              style={{ transition: `border-color var(--duration-fast) ease, box-shadow var(--duration-fast) ease` }}
            />
            <kbd className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-mono bg-border/60 px-1.5 py-0.5 rounded">
              ⌘K
            </kbd>
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-3">

            {/* Worker status */}
            <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
              <span
                className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${
                  workerConnected === true
                    ? 'bg-emerald-400 animate-pulse'
                    : workerConnected === false
                    ? 'bg-amber-500'
                    : 'bg-muted-foreground/40'
                }`}
              />
              <span>
                {workerConnected === true
                  ? 'Worker active'
                  : workerConnected === false
                  ? 'Simulation mode'
                  : 'Connecting…'}
              </span>
            </div>

            {/* Separator */}
            <div className="h-5 w-px bg-border" />

            {/* Notifications */}
            <button
              className="btn-tactile relative h-8 w-8 rounded-lg bg-muted/60 border border-border/60 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
              aria-label="Notifications"
            >
              <Bell size={15} />
              {notifCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 bg-primary rounded-full text-[8px] text-white font-bold flex items-center justify-center">
                  {notifCount}
                </span>
              )}
            </button>

            {/* Avatar */}
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-primary/15 border border-primary/20 flex items-center justify-center text-xs font-bold text-primary">
                DT
              </div>
              <div className="hidden md:block leading-none">
                <p className="text-xs font-semibold text-foreground">dtar</p>
                <p className="text-[10px] text-muted-foreground font-mono mt-0.5">Lead AI Architect</p>
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable content */}
        <main className="flex-1 overflow-y-auto p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Create Workspace Modal */}
      <Dialog open={isCreateModalOpen} onOpenChange={handleCreateModalChange}>
        <DialogContent className="sm:max-w-md bg-card border border-border text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold tracking-tight text-foreground">Add Project Workspace</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Initialize a new repository workspace scope for agent development.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                Workspace Name
              </label>
              <input
                type="text"
                placeholder="e.g. Stripe checkout service"
                value={newProjName}
                onChange={e => setNewProjName(e.target.value)}
                className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                Description
              </label>
              <textarea
                placeholder="e.g. Project scope handling payments integration..."
                value={newProjDesc}
                onChange={e => setNewProjDesc(e.target.value)}
                rows={2}
                className="w-full bg-muted border border-border rounded-lg p-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40 resize-none leading-normal"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                Project Folder
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Choose a local repository folder"
                  value={newProjPath}
                  readOnly
                  className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm font-mono text-foreground/90 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={pickProjectDirectory}
                  disabled={isPickingDirectory}
                  className="btn-tactile inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-muted px-3 text-xs font-semibold text-foreground hover:bg-muted/80 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FolderOpen size={14} />
                  <span>{isPickingDirectory ? 'Opening…' : 'Choose Folder'}</span>
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Opens your system folder picker through the local worker and stores the selected path automatically.
              </p>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block">
                GitHub Repository URL (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. https://github.com/dtar/stripe-checkout"
                value={newProjGit}
                onChange={e => setNewProjGit(e.target.value)}
                className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
              />
            </div>
            {createWorkspaceError && (
              <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {createWorkspaceError}
              </p>
            )}
          </div>
          <DialogFooter className="sm:justify-end gap-2 pt-2 border-t border-border/40">
            <button
              onClick={() => handleCreateModalChange(false)}
              className="btn-tactile px-4 py-2 rounded-lg bg-muted border border-border text-xs font-semibold hover:bg-muted/80 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleCreateWorkspace}
              disabled={!newProjName.trim() || !newProjPath.trim() || isPickingDirectory}
              className="btn-tactile px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-40"
            >
              Create Workspace
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
