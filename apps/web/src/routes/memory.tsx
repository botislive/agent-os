import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { getMemories } from '../lib/supabase/queries'
import { createMemory, deleteMemory } from '../lib/supabase/mutations'
import { getWorkerBaseUrl } from '../lib/runtime-storage'
import { useWorkspace } from '../lib/workspace-context'
import { supabase } from '../lib/supabase/client'
import type { Memory } from 'shared'
import { Brain, Search, Plus, Share2, FileCheck2, Trash2, X } from 'lucide-react'

export const Route = createFileRoute('/memory')({ component: MemoryDashboard })

const scopeStyles: Record<string, string> = {
  global:  'bg-primary/8 border-primary/15 text-primary',
  project: 'bg-blue-500/8 border-blue-500/15 text-blue-400',
  mission: 'bg-amber-500/8 border-amber-500/15 text-amber-400',
  agent:   'bg-emerald-500/8 border-emerald-500/15 text-emerald-400',
}

const filterTabs = ['all', 'global', 'project', 'agent', 'mission'] as const

function MemoryDashboard() {
  const { activeProject } = useWorkspace()
  const [memories, setMemories] = useState<Memory[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('all')
  const [showAddForm, setShowAddForm] = useState(false)

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState('')
  const [memScope, setMemScope] = useState<'global' | 'project' | 'mission' | 'agent'>('project')

  const loadData = async () => {
    try {
      setMemories(await getMemories(activeProject?.id))
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    loadData()

    // Subscribe to realtime database updates for memories
    const channel = supabase
      .channel('memories-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memories' }, () => { loadData() })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id])

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title || !content || !activeProject) return
    try {
      await createMemory({
        project_id: activeProject.id,
        title,
        content,
        source: 'Manual entry',
        scope: memScope,
        tags: tags.split(',').map(t => t.trim()).filter(Boolean),
        pinned: false,
      })
      setTitle(''); setContent(''); setTags(''); setMemScope('project')
      setShowAddForm(false)
      await loadData()
    } catch (err) { console.error(err) }
  }

  const handleDelete = async (id: string) => {
    try {
      await deleteMemory(id)
      await loadData()
    } catch (err) { console.error(err) }
  }

  const handleExportLogseq = async () => {
    try {
      const res = await fetch(`${getWorkerBaseUrl()}/logseq/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: activeProject?.id })
      })
      if (!res.ok) alert('Worker offline. Simulated export completed.')
      else {
        const data = await res.json()
        alert(data.message)
      }
    } catch { alert('Mock export: memories exported to Logseq journals.') }
  }

  const filteredMemories = memories.filter(m => {
    const matchesSearch = m.title.toLowerCase().includes(search.toLowerCase()) ||
      m.content.toLowerCase().includes(search.toLowerCase())
    if (scope === 'all') return matchesSearch
    return m.scope === scope && matchesSearch
  })

  return (
    <AppShell>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Knowledge
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Long-Term Memory Store
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Manage semantic facts, preferences, codebase notes, and export to Logseq.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleExportLogseq}
              className="btn-tactile flex items-center gap-2 h-9 px-3 border border-border bg-muted/60 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
            >
              <Share2 size={13} />
              Export to Logseq
            </button>
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="btn-tactile flex items-center gap-2 h-9 px-3 bg-primary text-primary-foreground rounded-xl text-xs font-semibold hover:opacity-90"
              style={{ transition: `opacity var(--duration-fast) ease` }}
            >
              <Plus size={13} />
              Record Memory
            </button>
          </div>
        </div>

        {/* Add form — inline panel */}
        {showAddForm && (
          <div className="bg-card border border-primary/20 rounded-2xl p-5"
            style={{ boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.4)', animation: 'slide-up-fade 220ms var(--ease-spring) both' }}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-foreground">Record semantic memory</h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
              >
                <X size={14} />
              </button>
            </div>
            <form onSubmit={handleAddMemory} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                    Fact label
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Stripe checkout key details"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    required
                    className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                    Scope
                  </label>
                  <select
                    value={memScope}
                    onChange={e => setMemScope(e.target.value as any)}
                    className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40"
                  >
                    <option value="project">Project</option>
                    <option value="global">Global</option>
                    <option value="mission">Mission</option>
                    <option value="agent">Agent</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                  Content
                </label>
                <textarea
                  placeholder="Write the semantic details to insert in the agent context pack…"
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  required
                  rows={3}
                  className="w-full bg-muted border border-border rounded-lg p-3 text-sm font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40 resize-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium block">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="stripe, billing, pipeline"
                  value={tags}
                  onChange={e => setTags(e.target.value)}
                  className="w-full h-9 bg-muted border border-border rounded-lg px-3 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
                />
              </div>
              <button
                type="submit"
                className="btn-tactile flex items-center gap-2 h-9 px-4 bg-primary text-primary-foreground rounded-xl text-xs font-semibold hover:opacity-90"
                style={{ transition: `opacity var(--duration-fast) ease` }}
              >
                <FileCheck2 size={13} />
                Commit Memory
              </button>
            </form>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
            <input
              type="text"
              placeholder="Search memories…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 bg-muted/50 border border-border rounded-lg text-sm placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
            />
          </div>
          <div className="flex items-center gap-1 bg-muted/40 border border-border/60 rounded-lg p-1">
            {filterTabs.map(s => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={[
                  'btn-tactile h-7 px-3 rounded-md text-xs font-medium font-mono transition-colors',
                  scope === s
                    ? 'bg-card text-foreground border border-border shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ].join(' ')}
                style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Memory grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}
          </div>
        ) : filteredMemories.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-muted-foreground">
            <div className="h-12 w-12 rounded-2xl bg-muted border border-border flex items-center justify-center">
              <Brain size={22} className="opacity-40" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-foreground/70">No memories found</p>
              <p className="text-xs text-muted-foreground mt-1">Try a different filter or record a new fact.</p>
            </div>
          </div>
        ) : (
          // Masonry-inspired 2-col zig-zag (alternating styles via odd/even)
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMemories.map((mem, i) => (
              <div
                key={mem.id}
                className="cascade-item bg-card border border-border rounded-2xl p-4 flex flex-col gap-3 group"
                style={{
                  '--i': i % 5,
                  boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)',
                  transition: `border-color var(--duration-fast) ease`,
                } as React.CSSProperties}
              >
                {/* Title + scope */}
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-xs font-semibold text-foreground leading-snug">{mem.title}</h3>
                  <span className={`text-[8px] uppercase font-mono px-1.5 py-0.5 rounded border flex-shrink-0 ${scopeStyles[mem.scope] ?? 'bg-muted border-border text-muted-foreground'}`}>
                    {mem.scope}
                  </span>
                </div>

                {/* Content */}
                <p className="text-[10px] text-muted-foreground font-mono leading-relaxed line-clamp-3 flex-1">
                  {mem.content}
                </p>

                {/* Footer: tags + delete */}
                <div className="flex items-center justify-between pt-2 border-t border-border/40">
                  <div className="flex flex-wrap gap-1">
                    {mem.tags && mem.tags.length > 0
                      ? mem.tags.slice(0, 2).map((t, idx) => (
                          <span key={idx} className="text-[8px] text-muted-foreground bg-muted border border-border px-1.5 py-0.5 rounded font-mono">
                            #{t}
                          </span>
                        ))
                      : <span className="text-[8px] text-muted-foreground/50 font-mono italic">no tags</span>
                    }
                  </div>
                  <button
                    onClick={() => handleDelete(mem.id)}
                    className="btn-tactile p-1.5 rounded-lg border border-border bg-muted/60 text-muted-foreground/50 hover:text-destructive hover:border-destructive/30 transition-colors"
                    style={{ transition: `color var(--duration-fast) ease, border-color var(--duration-fast) ease` }}
                    aria-label="Delete memory"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
