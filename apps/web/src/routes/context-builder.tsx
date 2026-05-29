import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import AppShell from '../components/AppShell'
import { getMemories } from '../lib/supabase/queries'
import { createContextPack } from '../lib/supabase/mutations'
import { getWorkerBaseUrl } from '../lib/runtime-storage'
import { useWorkspace } from '../lib/workspace-context'
import { supabase } from '../lib/supabase/client'
import type { Memory } from 'shared'
import { Brain, FileCode, Sparkles, Zap } from 'lucide-react'

export const Route = createFileRoute('/context-builder')({ component: ContextBuilder })

type RepoSourceFile = {
  path: string
  sizeBytes: number
  sizeLabel: string
  tokens: number
}

type LogseqPageSummary = {
  id: string
  title: string
  tokens: number
}

type ContextBuilderResponse = {
  success: boolean
  repoPath: string
  sourceFiles: RepoSourceFile[]
}

function estimateTokenCount(value: string) {
  return Math.max(1, Math.round(value.length / 4))
}

function ContextBuilder() {
  const { activeProject } = useWorkspace()
  const [memories, setMemories] = useState<Memory[]>([])
  const [logseqPages, setLogseqPages] = useState<LogseqPageSummary[]>([])
  const [sourceFiles, setSourceFiles] = useState<RepoSourceFile[]>([])
  const [sourceRepoPath, setSourceRepoPath] = useState<string | null>(null)
  const [sourceFilesError, setSourceFilesError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [selectedItems, setSelectedItems] = useState<string[]>([])
  const [userInstructions, setUserInstructions] = useState('')
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  const loadMemories = async () => {
    const memList = await getMemories(activeProject?.id)
    const packMemories = memList.filter(memory => memory.source !== 'Logseq')
    const logseqMemories = memList
      .filter(memory => memory.source === 'Logseq')
      .map(memory => ({
        id: memory.id,
        title: memory.title,
        tokens: estimateTokenCount(memory.content),
      }))

    setMemories(packMemories)
    setLogseqPages(logseqMemories)
    setSelectedItems(current => {
      const availableIds = new Set(packMemories.map(memory => memory.id))
      const retained = current.filter(id => availableIds.has(id))
      if (retained.length > 0) {
        return retained
      }
      return packMemories.length > 0 ? [packMemories[0].id] : []
    })
  }

  const loadSourceFiles = async () => {
    if (!activeProject?.id) {
      setSourceFiles([])
      setSourceRepoPath(activeProject?.repo_path || null)
      setSourceFilesError(null)
      return
    }

    try {
      const response = await fetch(`${getWorkerBaseUrl()}/context-builder/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: activeProject.id }),
      })

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || `Worker returned ${response.status}`)
      }

      const payload = (await response.json()) as ContextBuilderResponse
      setSourceFiles(payload.sourceFiles)
      setSourceRepoPath(payload.repoPath)
      setSourceFilesError(null)
    } catch (error) {
      console.error(error)
      setSourceFiles([])
      setSourceRepoPath(activeProject.repo_path || null)
      setSourceFilesError(error instanceof Error ? error.message : 'Unable to load repository files.')
    }
  }

  useEffect(() => {
    setLoading(true)
    setSaveMessage(null)
    setSelectedItems([])
    setUserInstructions('')

    Promise.allSettled([loadMemories(), loadSourceFiles()])
      .finally(() => setLoading(false))

    const channel = supabase
      .channel('context-builder-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memories' }, () => {
        loadMemories().catch(console.error)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id])

  const toggleMemory = (id: string) =>
    setSelectedItems(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]))

  const handleAutoAssemble = () => {
    setSelectedItems(memories.map(memory => memory.id))
    setUserInstructions(current => (
      current.trim().length > 0
        ? current
        : 'Prefer scoped changes inside the active repository. Require approval before destructive commands, schema changes, or git pushes.'
    ))
  }

  const handleSaveContextPack = async () => {
    if (!activeProject || saving) return

    const selectedMemories = memories.filter(memory => selectedItems.includes(memory.id))
    const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
    const summary = [
      `${sourceFiles.length} repository files`,
      `${logseqPages.length} Logseq pages`,
      `${selectedMemories.length} selected memories`,
      userInstructions.trim().length > 0 ? 'custom guardrails included' : 'no custom guardrails',
    ].join(' · ')

    const items = [
      ...sourceFiles.map(file => ({
        type: 'file',
        path: file.path,
        size_bytes: file.sizeBytes,
        tokens: file.tokens,
      })),
      ...logseqPages.map(page => ({
        type: 'logseq_page',
        id: page.id,
        title: page.title,
        tokens: page.tokens,
      })),
      ...selectedMemories.map(memory => ({
        type: 'memory',
        id: memory.id,
        title: memory.title,
        source: memory.source,
        scope: memory.scope,
        tokens: estimateTokenCount(memory.content),
      })),
      ...(userInstructions.trim().length > 0
        ? [{ type: 'guardrails', content: userInstructions.trim(), tokens: estimateTokenCount(userInstructions) }]
        : []),
    ]

    setSaving(true)
    setSaveMessage(null)

    try {
      await createContextPack({
        name: `${activeProject.name} Context Pack ${timestamp}`,
        scope: 'project',
        project_id: activeProject.id,
        items,
        summary,
        token_estimate: totalTokens,
      })
      setSaveMessage(`Saved a live context pack for ${activeProject.name}.`)
    } catch (error) {
      console.error(error)
      setSaveMessage(error instanceof Error ? error.message : 'Failed to save context pack.')
    } finally {
      setSaving(false)
    }
  }

  const selectedMemories = memories.filter(memory => selectedItems.includes(memory.id))
  const selectedMemoriesTokens = selectedMemories.reduce(
    (acc, memory) => acc + estimateTokenCount(memory.content),
    0,
  )
  const totalTokens = Math.round(
    selectedMemoriesTokens +
    sourceFiles.reduce((acc, file) => acc + file.tokens, 0) +
    logseqPages.reduce((acc, page) => acc + page.tokens, 0) +
    (userInstructions.trim().length > 0 ? estimateTokenCount(userInstructions) : 0)
  )
  const windowPct = Math.round((totalTokens / 32000) * 100)

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="skeleton h-7 w-52 rounded-lg" />
            <div className="skeleton h-4 w-80 rounded-md" />
          </div>
          <div className="grid grid-cols-3 gap-5">
            {[...Array(3)].map((_, i) => <div key={i} className="skeleton h-[380px] rounded-2xl" />)}
          </div>
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Context Engine
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Context Presets Builder
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Compile repository files, memories, and guardrails into structured context packages.
            </p>
          </div>
          <button
            onClick={handleAutoAssemble}
            className="btn-tactile flex items-center gap-2 h-9 px-4 border border-border bg-muted/60 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex-shrink-0"
            style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
          >
            <Sparkles size={13} className="text-primary" />
            Auto Assemble
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="space-y-4">
            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/50">
                <div className="flex items-center gap-2 min-w-0">
                  <FileCode size={13} className="text-muted-foreground flex-shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-foreground">Codebase Files</h3>
                    <p className="text-[9px] text-muted-foreground font-mono truncate">
                      {sourceRepoPath || activeProject?.repo_path || 'No repo path configured'}
                    </p>
                  </div>
                </div>
                <span className="text-[9px] font-mono text-muted-foreground flex-shrink-0">
                  {sourceFiles.length} files
                </span>
              </div>
              <div className="divide-y divide-border/40">
                {sourceFiles.length > 0 ? sourceFiles.map(file => (
                  <div key={file.path} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono text-foreground/80 block truncate">
                        {file.path}
                      </span>
                      <span className="text-[9px] text-muted-foreground font-mono">
                        {file.sizeLabel}
                      </span>
                    </div>
                    <span className="text-[9px] font-mono text-muted-foreground flex-shrink-0">
                      {file.tokens}t
                    </span>
                  </div>
                )) : (
                  <div className="px-4 py-5 text-[10px] text-muted-foreground font-mono leading-relaxed">
                    {sourceFilesError || 'No repository files available for the active project yet.'}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/50">
                <div className="flex items-center gap-2">
                  <Brain size={13} className="text-muted-foreground" />
                  <h3 className="text-xs font-semibold text-foreground">Logseq Pages</h3>
                </div>
                <span className="text-[9px] font-mono text-muted-foreground">
                  {logseqPages.length} pages
                </span>
              </div>
              <div className="divide-y divide-border/40">
                {logseqPages.length > 0 ? logseqPages.map(page => (
                  <div key={page.id} className="flex items-center justify-between px-4 py-2.5 gap-3">
                    <span className="text-[10px] font-mono text-foreground/80 truncate max-w-[220px]">
                      {page.title}
                    </span>
                    <span className="text-[9px] font-mono text-muted-foreground flex-shrink-0">
                      {page.tokens}t
                    </span>
                  </div>
                )) : (
                  <div className="px-4 py-5 text-[10px] text-muted-foreground font-mono">
                    No imported Logseq pages for this project.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-card border border-border rounded-2xl overflow-hidden"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <div className="px-4 py-3 border-b border-border/50">
                <h3 className="text-xs font-semibold text-foreground">Memory Pack</h3>
                <p className="text-[9px] text-muted-foreground mt-0.5">
                  {selectedItems.length}/{memories.length} selected
                </p>
              </div>
              <div className="divide-y divide-border/40 max-h-[280px] overflow-y-auto">
                {memories.length > 0 ? memories.map(memory => {
                  const isSelected = selectedItems.includes(memory.id)
                  return (
                    <button
                      key={memory.id}
                      onClick={() => toggleMemory(memory.id)}
                      className={[
                        'w-full flex items-start gap-3 px-4 py-3 text-left transition-colors border-l-2',
                        isSelected
                          ? 'bg-primary/5 border-l-primary'
                          : 'border-l-transparent hover:bg-muted/40',
                      ].join(' ')}
                      style={{ transition: `background-color var(--duration-fast) ease` }}
                    >
                      <div className={`h-4 w-4 rounded border flex items-center justify-center flex-shrink-0 mt-0.5 ${isSelected ? 'bg-primary border-primary' : 'border-border'}`}>
                        {isSelected && (
                          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 text-primary-foreground fill-none stroke-current" strokeWidth="2">
                            <polyline points="1.5,5 4,7.5 8.5,2.5" />
                          </svg>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{memory.title}</p>
                        <p className="text-[10px] text-muted-foreground font-mono line-clamp-1 mt-0.5">{memory.content}</p>
                      </div>
                    </button>
                  )
                }) : (
                  <div className="px-4 py-5 text-[10px] text-muted-foreground font-mono">
                    No project memories available yet.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl p-4"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium block mb-2">
                Guardrails & Preferences
              </label>
              <textarea
                value={userInstructions}
                onChange={event => setUserInstructions(event.target.value)}
                rows={4}
                placeholder="Add project-specific constraints, approval rules, or context preferences for this pack."
                className="w-full bg-muted border border-border rounded-xl p-3 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40 resize-none leading-relaxed"
                style={{ transition: `border-color var(--duration-fast) ease` }}
              />
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl flex flex-col overflow-hidden"
            style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
            <div className="px-5 py-4 border-b border-border/50">
              <h3 className="text-sm font-semibold text-foreground">Context Summary</h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Token consumption estimate</p>
            </div>

            <div className="flex-1 px-5 py-5 space-y-5">
              <div className="bg-muted/50 border border-border/50 rounded-xl p-4 space-y-3">
                <div className="flex justify-between items-end">
                  <div>
                    <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium">
                      Pack size
                    </p>
                    <p className="text-2xl font-bold tracking-tighter text-foreground font-mono mt-0.5">
                      {totalTokens.toLocaleString()}
                    </p>
                    <p className="text-[9px] text-muted-foreground font-mono mt-0.5">tokens</p>
                  </div>
                  <span className={`text-xs font-bold font-mono px-2 py-1 rounded border ${
                    windowPct > 85 ? 'bg-destructive/10 border-destructive/20 text-destructive'
                    : windowPct > 60 ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  }`}>
                    {windowPct}% ctx
                  </span>
                </div>
                <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      windowPct > 85 ? 'bg-destructive'
                      : windowPct > 60 ? 'bg-amber-400'
                      : 'bg-primary'
                    }`}
                    style={{ width: `${Math.min(windowPct, 100)}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                  />
                </div>
              </div>

              <div className="space-y-2 text-xs font-mono border-t border-border/40 pt-4">
                {[
                  { label: 'Source Files', value: `${sourceFiles.length}`, accent: 'text-foreground/70' },
                  { label: 'Logseq Pages', value: `${logseqPages.length}`, accent: 'text-foreground/70' },
                  { label: 'Selected Memories', value: `${selectedItems.length}/${memories.length}`, accent: 'text-emerald-400' },
                  { label: 'Repo Status', value: sourceFilesError ? 'Worker unavailable' : 'Connected', accent: sourceFilesError ? 'text-amber-400' : 'text-foreground/70' },
                ].map(({ label, value, accent }) => (
                  <div key={label} className="flex justify-between gap-4">
                    <span className="text-muted-foreground">{label}</span>
                    <span className={`${accent} text-right`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 pb-5">
              <button
                type="button"
                onClick={handleSaveContextPack}
                disabled={!activeProject || saving}
                className="btn-tactile w-full h-11 bg-primary text-primary-foreground rounded-xl text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60"
                style={{ transition: `opacity var(--duration-fast) ease` }}
              >
                <Zap size={14} />
                {saving ? 'Saving Pack…' : 'Save Preset Pack'}
              </button>
              {saveMessage && (
                <p className="mt-3 text-[10px] font-mono text-muted-foreground">
                  {saveMessage}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
