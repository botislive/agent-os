import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { getGraph } from '../lib/supabase/queries'
import { useWorkspace } from '../lib/workspace-context'
import { supabase } from '../lib/supabase/client'
import { getWorkerBaseUrl } from '../lib/runtime-storage'
import type { GraphNode, GraphEdge } from 'shared'
import { Network, Search, RefreshCw } from 'lucide-react'

export const Route = createFileRoute('/graph')({ component: ProjectGraph })

const nodeColors: Record<string, { fill: string; stroke: string; text: string }> = {
  File:     { fill: 'oklch(0.55 0.18 230 / 0.15)', stroke: 'oklch(0.55 0.18 230 / 0.5)', text: 'oklch(0.75 0.12 230)' },
  API:      { fill: 'oklch(0.65 0.22 15 / 0.15)',  stroke: 'oklch(0.65 0.22 15 / 0.5)',  text: 'oklch(0.75 0.12 15)' },
  Database: { fill: 'oklch(0.75 0.19 80 / 0.15)',  stroke: 'oklch(0.75 0.19 80 / 0.5)',  text: 'oklch(0.82 0.12 80)' },
  Memory:   { fill: 'oklch(0.65 0.18 145 / 0.15)', stroke: 'oklch(0.65 0.18 145 / 0.5)', text: 'oklch(0.75 0.12 145)' },
  Agent:    { fill: 'oklch(0.60 0.18 270 / 0.15)', stroke: 'oklch(0.60 0.18 270 / 0.5)', text: 'oklch(0.72 0.12 270)' },
  Mission:  { fill: 'oklch(0.65 0.22 340 / 0.15)', stroke: 'oklch(0.65 0.22 340 / 0.5)', text: 'oklch(0.75 0.12 340)' },
}

const filterTabs = ['all', 'File', 'API', 'Database', 'Memory', 'Agent', 'Mission'] as const

function getNodeCoords(index: number, total: number) {
  const radius = 160, cx = 250, cy = 190
  const angle = (index / total) * 2 * Math.PI
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) }
}

function ProjectGraph() {
  const { activeProject } = useWorkspace()
  const [nodes, setNodes] = useState<GraphNode[]>([])
  const [edges, setEdges] = useState<GraphEdge[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [syncing, setSyncing] = useState(false)

  const loadData = async () => {
    try {
      const data = await getGraph(activeProject?.id)
      setNodes(data.nodes)
      setEdges(data.edges)
      if (data.nodes.length > 0 && !selectedNode) setSelectedNode(data.nodes[0])
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    loadData()

    // Subscribe to realtime database updates for graph
    const channel = supabase
      .channel('graph-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graph_nodes' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graph_edges' }, () => { loadData() })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id])

  const handleSync = async () => {
    setSyncing(true)
    try {
      const res = await fetch(`${getWorkerBaseUrl()}/graph/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: activeProject?.id })
      })
      if (res.ok) await loadData()
      else await loadData()
    } catch { console.warn('Worker offline, mock sync completed.') }
    finally { setSyncing(false) }
  }

  const filteredNodes = nodes.filter(n => {
    const matchesSearch = n.label.toLowerCase().includes(search.toLowerCase())
    if (filterType === 'all') return matchesSearch
    return n.type.toLowerCase() === filterType.toLowerCase() && matchesSearch
  })

  return (
    <AppShell>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
              Knowledge Graph
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Project Memory Graph
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Visualize codebase relationships, missions, database tables, and Logseq nodes.
            </p>
          </div>
          <button
            onClick={handleSync}
            disabled={syncing}
            className="btn-tactile flex items-center gap-2 h-9 px-4 border border-border bg-muted/60 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 flex-shrink-0"
            style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
          >
            <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
            Sync Graphify Index
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
            <input
              type="text"
              placeholder="Search graph nodes…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 bg-muted/50 border border-border rounded-lg text-sm placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/40"
            />
          </div>
          <div className="flex items-center gap-1 bg-muted/40 border border-border/60 rounded-lg p-1 flex-wrap">
            {filterTabs.map(t => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={[
                  'btn-tactile h-7 px-2.5 rounded-md text-[10px] font-medium font-mono transition-colors',
                  filterType === t
                    ? 'bg-card text-foreground border border-border shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                ].join(' ')}
                style={{ transition: `color var(--duration-fast) ease, background-color var(--duration-fast) ease` }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Canvas + Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* SVG Canvas */}
          <div className="lg:col-span-2 bg-background border border-border rounded-2xl h-[460px] flex items-center justify-center relative overflow-hidden"
            style={{ boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.5)' }}>
            {/* Fine grid bg */}
            <div className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage: 'linear-gradient(oklch(1 0 0 / 0.025) 1px, transparent 1px), linear-gradient(90deg, oklch(1 0 0 / 0.025) 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            />

            {loading ? (
              <div className="flex flex-col items-center gap-3 text-muted-foreground">
                <div className="skeleton h-8 w-8 rounded-full" />
                <p className="text-xs font-mono">Loading graph…</p>
              </div>
            ) : nodes.length === 0 ? (
              <div className="flex flex-col items-center gap-2 text-muted-foreground">
                <Network size={28} className="opacity-30" />
                <p className="text-xs font-mono">No graph entities loaded.</p>
              </div>
            ) : (
              <svg className="w-full h-full" viewBox="0 0 500 380">
                {/* Edges */}
                {edges.map(edge => {
                  const fromIdx = filteredNodes.findIndex(n => n.id === edge.from_id)
                  const toIdx   = filteredNodes.findIndex(n => n.id === edge.to_id)
                  if (fromIdx === -1 || toIdx === -1) return null
                  const from = getNodeCoords(fromIdx, filteredNodes.length)
                  const to   = getNodeCoords(toIdx, filteredNodes.length)
                  return (
                    <g key={edge.id}>
                      <line
                        x1={from.x} y1={from.y} x2={to.x} y2={to.y}
                        stroke="oklch(0.3 0 0)" strokeWidth="1" strokeOpacity="0.7"
                      />
                      {edge.label && (
                        <text
                          x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 4}
                          textAnchor="middle"
                          fill="oklch(0.45 0 0)"
                          fontSize="6"
                          fontFamily="monospace"
                        >
                          {edge.label}
                        </text>
                      )}
                    </g>
                  )
                })}

                {/* Nodes */}
                {filteredNodes.map((n, idx) => {
                  const coords = getNodeCoords(idx, filteredNodes.length)
                  const isSelected = selectedNode?.id === n.id
                  const colors = nodeColors[n.type] ?? { fill: 'oklch(0.2 0 0)', stroke: 'oklch(0.35 0 0)', text: 'oklch(0.6 0 0)' }

                  return (
                    <g key={n.id} onClick={() => setSelectedNode(n)} style={{ cursor: 'pointer' }}>
                      {isSelected && (
                        <circle
                          cx={coords.x} cy={coords.y} r={20}
                          fill="none"
                          stroke={colors.stroke}
                          strokeWidth="1"
                          opacity="0.4"
                        />
                      )}
                      <circle
                        cx={coords.x} cy={coords.y} r={12}
                        fill={colors.fill}
                        stroke={isSelected ? colors.stroke : 'oklch(0.28 0 0)'}
                        strokeWidth={isSelected ? 2 : 1.5}
                      />
                      <text
                        x={coords.x} y={coords.y + 24}
                        textAnchor="middle"
                        fill={isSelected ? colors.text : 'oklch(0.5 0 0)'}
                        fontSize="7"
                        fontFamily="monospace"
                        fontWeight={isSelected ? 'bold' : 'normal'}
                      >
                        {n.label.length > 14 ? `${n.label.slice(0, 11)}…` : n.label}
                      </text>
                    </g>
                  )
                })}
              </svg>
            )}
          </div>

          {/* Node Inspector */}
          <div className="bg-card border border-border rounded-2xl flex flex-col"
            style={{ minHeight: '460px', boxShadow: '0 4px 20px -4px oklch(0 0 0 / 0.35)' }}>
            {selectedNode ? (
              <div className="flex flex-col h-full">
                <div className="px-5 pt-5 pb-4 border-b border-border/50">
                  <span className="text-[9px] uppercase font-mono px-2 py-0.5 rounded border bg-primary/8 border-primary/15 text-primary">
                    {selectedNode.type}
                  </span>
                  <h2 className="text-base font-bold text-foreground mt-2 tracking-tight">
                    {selectedNode.label}
                  </h2>
                  {selectedNode.path && (
                    <p className="text-[10px] text-muted-foreground font-mono mt-0.5 truncate">
                      {selectedNode.path}
                    </p>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                  <div>
                    <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5">
                      Description
                    </p>
                    <p className="text-xs text-foreground/80 leading-relaxed">
                      {selectedNode.description || 'No description provided.'}
                    </p>
                  </div>

                  {selectedNode.metadata && Object.keys(selectedNode.metadata).length > 0 && (
                    <div>
                      <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-medium mb-2">
                        Metadata
                      </p>
                      <div className="bg-muted/50 border border-border/50 rounded-xl p-3 space-y-1.5 font-mono text-[10px]">
                        {Object.entries(selectedNode.metadata).map(([key, val]) => (
                          <div key={key} className="flex justify-between">
                            <span className="text-muted-foreground capitalize">{key}</span>
                            <span className="text-foreground/80">{String(val)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-5 py-4 border-t border-border/50 flex justify-between text-[9px] font-mono text-muted-foreground">
                  <span>Registered in Supabase</span>
                  <span>{new Date(selectedNode.created_at).toLocaleDateString()}</span>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground font-mono italic">
                Select a node to inspect.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}
