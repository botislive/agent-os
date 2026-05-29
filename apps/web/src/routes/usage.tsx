import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import AppShell from '../components/AppShell'
import { getUsageAnalytics, getMissions, getAgents } from '../lib/supabase/queries'
import { calculateAnalytics, buildBudgetSummary, buildAgentUsageSummaries } from '../lib/analytics'
import { useWorkspace } from '../lib/workspace-context'
import { supabase } from '../lib/supabase/client'
import type { UsageEvent, Mission, Agent } from 'shared'
import { TrendingUp, Zap, CheckCircle, AlertCircle } from 'lucide-react'

export const Route = createFileRoute('/usage')({ component: UsageDashboard })

const insightIcon: Record<string, React.ReactNode> = {
  savings: <TrendingUp size={13} className="text-emerald-400 flex-shrink-0" />,
  star:    <CheckCircle size={13} className="text-primary flex-shrink-0" />,
  alert:   <AlertCircle size={13} className="text-amber-400 flex-shrink-0" />,
}

function UsageDashboard() {
  const { activeProject } = useWorkspace()
  const [usage, setUsage] = useState<UsageEvent[]>([])
  const [missions, setMissions] = useState<Mission[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)

  const loadData = async () => {
    try {
      const projId = activeProject?.id
      const [usageList, missList, agentList] = await Promise.all([
        getUsageAnalytics(),
        getMissions(projId),
        getAgents()
      ])

      // Prefer the new project_id, with mission membership as a legacy fallback.
      const missionIds = new Set(missList.map(m => m.id))
      const filteredUsage = projId
        ? usageList.filter(u =>
            u.project_id === projId ||
            (u.mission_id ? missionIds.has(u.mission_id) : false),
          )
        : usageList

      setUsage(filteredUsage)
      setMissions(missList)
      setAgents(agentList)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()

    const channel = supabase
      .channel('usage-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'usage_events' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missions' }, () => { loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, () => { loadData() })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeProject?.id])

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="skeleton h-7 w-52 rounded-lg" />
            <div className="skeleton h-4 w-80 rounded-md" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => <div key={i} className="skeleton h-28 rounded-2xl" />)}
          </div>
          <div className="grid grid-cols-3 gap-5">
            <div className="col-span-2 skeleton h-80 rounded-2xl" />
            <div className="skeleton h-80 rounded-2xl" />
          </div>
        </div>
      </AppShell>
    )
  }

  const analytics = calculateAnalytics(usage, agents)
  const hasUsageData = analytics.totalRequests > 0 || analytics.tokensUsed > 0 || analytics.estimatedCost > 0
  const agentUsageSummaries = buildAgentUsageSummaries(usage, agents)

  const generateInsights = () => {
    if (!hasUsageData) {
      return [{
        title: 'No usage telemetry recorded yet',
        text: 'This project has no captured token or cost data yet. New worker runs will populate this view as usage events are written.',
        type: 'alert'
      }]
    }

    const list = []
    
    // 1. Highest expenditure agent
    if (analytics.agentBreakdown.length > 0) {
      const sortedByCost = [...analytics.agentBreakdown].sort((a, b) => b.cost - a.cost)
      const topAgent = sortedByCost[0]
      if (topAgent.cost > 0) {
        list.push({
          title: `Highest expenditure: ${topAgent.name}`,
          text: `${topAgent.name} has consumed $${topAgent.cost.toFixed(4)} over ${topAgent.runs} runs. Consider optimizing prompt length or context size.`,
          type: 'savings'
        })
      }
    }
    
    // 2. High performer
    if (analytics.agentBreakdown.length > 0) {
      const sortedByRuns = [...analytics.agentBreakdown].sort((a, b) => b.runs - a.runs)
      const mostActive = sortedByRuns[0]
      if (mostActive.runs > 0 && mostActive.successRate >= 90) {
        list.push({
          title: `${mostActive.name} high performer`,
          text: `Completed ${mostActive.runs} execution steps with a ${mostActive.successRate}% success rate, representing high operational trust.`,
          type: 'star'
        })
      }
    }

    // 3. System Health / alert
    const failedMissions = missions.filter(m => m.status === 'failed').length
    if (failedMissions > 0) {
      list.push({
        title: `${failedMissions} failed missions detected`,
        text: `Some missions failed execution requirements. Audit execution logs for runtime exceptions.`,
        type: 'alert'
      })
    } else {
      list.push({
        title: `All systems nominal`,
        text: `Observed request success rate is ${analytics.successRate}%. Current budget usage is within tracked thresholds for this project.`,
        type: 'star'
      })
    }

    return list.slice(0, 3)
  }

  const insights = generateInsights()

  const avgCostPerRun = analytics.totalRequests > 0 ? (analytics.estimatedCost / analytics.totalRequests) : 0
  const budgetSummary = buildBudgetSummary(activeProject?.limits, analytics)

  const compactMetrics = [
    { label: 'Usage', value: budgetSummary.tokenUsage.toLocaleString(), sub: 'Tracked tokens', accent: false },
    { label: 'Limit', value: budgetSummary.tokenLimit.toLocaleString(), sub: 'Token quota', accent: false },
    { label: 'Remaining', value: `${budgetSummary.tokenRemainingPercent}%`, sub: 'Quota left', accent: true },
    { label: 'Spend', value: `$${budgetSummary.spendUsage.toFixed(2)}`, sub: `Cap $${budgetSummary.spendLimit.toFixed(2)}`, accent: false },
  ]

  return (
    <AppShell>
      <div className="space-y-7">

        {/* Header */}
        <div>
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">
            Analytics
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Usage & Cost Analytics
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Audit token expenditures, quota usage, remaining budget, and optimize spend.
          </p>
        </div>

        {/* Top metrics — asymmetric: one larger card + 4 compact */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[2fr_repeat(4,minmax(0,1fr))]">
          {/* Large cost card */}
          <div className="bg-card border border-border rounded-2xl p-6 flex flex-col justify-between"
            style={{ boxShadow: '0 8px 24px -8px oklch(0 0 0 / 0.35)' }}>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                Accumulated Cost
              </p>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-4xl font-bold tracking-tighter text-foreground font-mono">
                  ${analytics.estimatedCost.toFixed(4)}
                </span>
                <span className="text-xs text-muted-foreground font-mono">Avg ${avgCostPerRun.toFixed(4)}/req</span>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-border/50 flex justify-between text-[10px] font-mono text-muted-foreground">
              <span>Tokens used</span>
              <span className="text-foreground/70">{analytics.tokensUsed.toLocaleString()}</span>
            </div>
          </div>

          {/* 4 compact stacked-style cards */}
          {compactMetrics.map(m => (
            <div key={m.label} className="bg-card border border-border rounded-2xl p-5 flex flex-col justify-between"
              style={{ boxShadow: '0 4px 12px -4px oklch(0 0 0 / 0.3)' }}>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                {m.label}
              </p>
              <p className={`text-2xl font-bold tracking-tight mt-2 font-mono ${m.accent ? 'text-emerald-400' : 'text-foreground'}`}>
                {m.value}
              </p>
              <p className="text-[10px] text-muted-foreground font-mono mt-1">{m.sub}</p>
            </div>
          ))}
        </div>

        {/* Live agent windows */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden"
          style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
          <div className="px-6 py-4 border-b border-border/50 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Live Agent Windows</h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                Rolling per-agent usage windows from recorded telemetry and configured agent limits.
              </p>
            </div>
            <span className="text-[10px] font-mono text-muted-foreground">
              {agentUsageSummaries.length} agents
            </span>
          </div>
          {agentUsageSummaries.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-border/50">
              {agentUsageSummaries.map(row => (
                <div key={row.id} className="px-6 py-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">{row.name}</h4>
                      <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                        {row.provider} · {row.windowHours}h window · {row.requests} requests
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                        Spend remaining
                      </p>
                      <p className="text-sm font-bold font-mono text-primary">
                        {row.spendRemainingPercent}%
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                      <span>Spend</span>
                      <span className="text-foreground/70">
                        ${row.spendUsage.toFixed(2)} / ${row.spendLimit.toFixed(2)}
                      </span>
                    </div>
                    <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${row.spendRemainingPercent}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                      />
                    </div>

                    <div className="flex justify-between text-[10px] font-mono text-muted-foreground pt-2">
                      <span>Tokens</span>
                      <span className="text-foreground/70">
                        {row.tokensUsed.toLocaleString()} / {row.tokenLimit.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-400"
                        style={{ width: `${row.tokenRemainingPercent}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                      />
                    </div>
                  </div>

                  <div className="flex justify-between text-[10px] font-mono text-muted-foreground pt-1">
                    <span>Spend left: ${row.spendRemaining.toFixed(2)}</span>
                    <span>Token left: {row.tokenRemaining.toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-6 py-10 text-sm text-muted-foreground">
              No agents available to summarise live usage.
            </div>
          )}
        </div>

        {/* Middle row: expenditure table + insights */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Agent expenditure table */}
          <div className="xl:col-span-2 bg-card border border-border rounded-2xl overflow-hidden"
            style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
            <div className="px-6 py-4 border-b border-border/50">
              <h3 className="text-sm font-semibold text-foreground">AI Workforce Expenditure</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30">
                    <th className="text-left px-6 py-3 text-[9px] uppercase tracking-widest text-muted-foreground font-medium">Agent</th>
                    <th className="text-left px-4 py-3 text-[9px] uppercase tracking-widest text-muted-foreground font-medium">Runs</th>
                    <th className="text-left px-4 py-3 text-[9px] uppercase tracking-widest text-muted-foreground font-medium">Success</th>
                    <th className="text-left px-4 py-3 text-[9px] uppercase tracking-widest text-muted-foreground font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {analytics.agentBreakdown.length > 0 ? analytics.agentBreakdown.map((row, idx) => (
                    <tr key={idx} className="hover:bg-muted/20 transition-colors"
                      style={{ transition: `background-color var(--duration-fast) ease` }}>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-6 w-6 rounded-lg bg-primary/8 text-primary text-[9px] font-bold flex items-center justify-center border border-primary/15">
                            {row.name.charAt(0)}
                          </div>
                          <span className="font-semibold text-foreground/80">{row.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground">{row.runs} runs</td>
                      <td className="px-4 py-3.5 text-emerald-400">{row.successRate}%</td>
                      <td className="px-4 py-3.5 text-foreground/70 font-mono">${row.cost}</td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={4} className="px-6 py-10 text-center text-xs text-muted-foreground">
                        No tracked usage events for this project yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Insights */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden"
            style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
            <div className="px-5 py-4 border-b border-border/50 flex items-center gap-2">
              <Zap size={14} className="text-primary" />
              <h3 className="text-sm font-semibold text-foreground">Budget Insights</h3>
            </div>
            <div className="divide-y divide-border/40">
              {insights.map((ins, idx) => (
                <div key={idx} className="p-4 space-y-1.5">
                  <div className="flex items-start gap-2">
                    {insightIcon[ins.type]}
                    <h4 className="text-xs font-semibold text-foreground leading-snug">{ins.title}</h4>
                  </div>
                  <p className="text-[10px] text-muted-foreground font-mono leading-relaxed pl-5">{ins.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Provider share breakdown */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden"
          style={{ boxShadow: '0 4px 16px -4px oklch(0 0 0 / 0.3)' }}>
          <div className="px-6 py-4 border-b border-border/50">
            <h3 className="text-sm font-semibold text-foreground">LLM Provider Distribution</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              Budget allocations by endpoint provider
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border/50">
            {analytics.providerBreakdown.length > 0 ? analytics.providerBreakdown.map((row, idx) => (
              <div key={idx} className="px-6 py-5 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold text-foreground">{row.name}</span>
                  <span className="text-xs font-bold font-mono text-primary">{row.share}%</span>
                </div>
                <div className="w-full bg-muted h-[3px] rounded-full overflow-hidden">
                  <div
                    className="bg-primary h-full rounded-full"
                    style={{ width: `${row.share}%`, transition: `width var(--duration-slow) var(--ease-out-quart)` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                  <span>Operational cost</span>
                  <span className="text-foreground/70">${row.cost}</span>
                </div>
              </div>
            )) : (
              <div className="px-6 py-10 text-sm text-muted-foreground md:col-span-3">
                Provider cost distribution will appear after usage events are recorded.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}
