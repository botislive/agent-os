import type { UsageEvent, Agent } from 'shared'

export interface AnalyticsSummary {
  totalRequests: number
  tokensUsed: number
  estimatedCost: number
  successRate: number
  averageRuntimeSec: number
  agentBreakdown: Array<{ name: string; cost: number; runs: number; successRate: number }>
  dailyTrends: Array<{ date: string; cost: number; requests: number }>
  providerBreakdown: Array<{ name: string; cost: number; share: number }>
}

export interface BudgetSummary {
  tokenUsage: number
  tokenLimit: number
  tokenRemaining: number
  tokenRemainingPercent: number
  spendUsage: number
  spendLimit: number
  spendRemaining: number
  spendRemainingPercent: number
}

export interface AgentUsageSummary {
  id: string
  name: string
  provider: string
  windowHours: number
  requests: number
  tokensUsed: number
  tokenLimit: number
  tokenRemaining: number
  tokenRemainingPercent: number
  spendUsage: number
  spendLimit: number
  spendRemaining: number
  spendRemainingPercent: number
}

function getNumericLimit(
  limits: Record<string, any> | undefined,
  keys: string[],
  fallback: number,
) {
  for (const key of keys) {
    const value = limits?.[key]
    const parsed = typeof value === 'string' ? Number(value) : value
    if (Number.isFinite(parsed) && Number(parsed) > 0) {
      return Number(parsed)
    }
  }

  return fallback
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function getAgentIdentity(ev: UsageEvent, agentNameById: Map<string, string>) {
  if (ev.agent_id) {
    return agentNameById.get(ev.agent_id) || ev.agent_name
  }

  return ev.agent_name
}

export function calculateAnalytics(
  usageEvents: UsageEvent[],
  agents: Agent[] = [],
): AnalyticsSummary {
  let totalRequests = 0
  let tokensUsed = 0
  let estimatedCost = 0
  let successfulRequests = 0

  const agentMap = new Map<string, { cost: number; runs: number; success: number }>()
  const agentNameById = new Map(agents.map(agent => [agent.id, agent.name]))
  const dailyMap = new Map<string, { label: string; cost: number; requests: number }>()
  const providerMap = new Map<string, number>()

  for (const agent of agents) {
    agentMap.set(agent.name, { cost: 0, runs: 0, success: 0 })
  }

  for (const ev of usageEvents) {
    const requestCount = Math.max(0, ev.request_count || 0)
    const inputTokens = Math.max(0, ev.input_tokens || 0)
    const outputTokens = Math.max(0, ev.output_tokens || 0)
    const eventCost = Number(ev.estimated_cost) || 0
    const agentName = getAgentIdentity(ev, agentNameById)

    totalRequests += requestCount
    tokensUsed += inputTokens + outputTokens
    estimatedCost += eventCost

    // Agent breakdown
    const currentAgent = agentMap.get(agentName) || { cost: 0, runs: 0, success: 0 }
    currentAgent.cost += eventCost
    currentAgent.runs += requestCount
    if (ev.status === 'success') {
      currentAgent.success += requestCount
      successfulRequests += requestCount
    }
    agentMap.set(agentName, currentAgent)

    // Daily breakdown sorted by stable ISO key, rendered with a short label.
    const dateObj = new Date(ev.created_at)
    const hasValidDate = !Number.isNaN(dateObj.getTime())
    const dateKey = hasValidDate ? dateObj.toISOString().slice(0, 10) : ev.created_at
    const dateLabel = hasValidDate ? dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ev.created_at
    const currentDaily = dailyMap.get(dateKey) || { label: dateLabel, cost: 0, requests: 0 }
    currentDaily.cost += eventCost
    currentDaily.requests += requestCount
    dailyMap.set(dateKey, currentDaily)

    // Provider breakdown
    const currentProvCost = providerMap.get(ev.provider) || 0
    providerMap.set(ev.provider, currentProvCost + eventCost)
  }

  const successRate = totalRequests > 0 ? Math.round((successfulRequests / totalRequests) * 100) : 0

  // Map Agent Breakdown
  const agentBreakdown = Array.from(agentMap.entries())
    .map(([name, data]) => ({
      name,
      cost: parseFloat(data.cost.toFixed(4)),
      runs: data.runs,
      successRate: data.runs > 0 ? Math.round((data.success / data.runs) * 100) : 0
    }))
    .filter(agent => agent.runs > 0 || agent.cost > 0)
    .sort((a, b) => {
      if (b.cost !== a.cost) return b.cost - a.cost
      if (b.runs !== a.runs) return b.runs - a.runs
      return a.name.localeCompare(b.name)
    })

  // Map Daily trends in chronological order.
  const dailyTrends = Array.from(dailyMap.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([, data]) => ({
      date: data.label,
      cost: parseFloat(data.cost.toFixed(4)),
      requests: data.requests
    }))

  // Map Provider Breakdown
  const totalCostVal = estimatedCost
  const providerBreakdown = Array.from(providerMap.entries())
    .sort(([, costA], [, costB]) => costB - costA)
    .map(([name, cost]) => ({
      name,
      cost: parseFloat(cost.toFixed(4)),
      share: totalCostVal > 0 ? Math.round((cost / totalCostVal) * 100) : 0
    }))

  return {
    totalRequests,
    tokensUsed,
    estimatedCost: parseFloat(estimatedCost.toFixed(4)),
    successRate,
    averageRuntimeSec: 0,
    agentBreakdown,
    dailyTrends,
    providerBreakdown,
  }
}

export function buildBudgetSummary(
  limits: Record<string, any> | undefined,
  analytics: AnalyticsSummary,
): BudgetSummary {
  const tokenLimit = getNumericLimit(
    limits,
    ['token_quota', 'tokenLimit', 'token_limit', 'monthly_token_quota', 'usage_limit_tokens'],
    1000000,
  )
  const spendLimit = getNumericLimit(
    limits,
    ['spend_limit_usd', 'monthly_spend_usd', 'spendLimitUsd', 'budget_usd', 'budget'],
    100,
  )

  const tokenUsage = Math.max(0, analytics.tokensUsed)
  const spendUsage = Math.max(0, analytics.estimatedCost)
  const tokenRemaining = Math.max(tokenLimit - tokenUsage, 0)
  const spendRemaining = Math.max(spendLimit - spendUsage, 0)

  return {
    tokenUsage: Math.round(tokenUsage),
    tokenLimit: Math.round(tokenLimit),
    tokenRemaining: Math.round(tokenRemaining),
    tokenRemainingPercent: tokenLimit > 0 ? clampPercent((tokenRemaining / tokenLimit) * 100) : 0,
    spendUsage: parseFloat(spendUsage.toFixed(4)),
    spendLimit: parseFloat(spendLimit.toFixed(2)),
    spendRemaining: parseFloat(spendRemaining.toFixed(4)),
    spendRemainingPercent: spendLimit > 0 ? clampPercent((spendRemaining / spendLimit) * 100) : 0,
  }
}

export function buildAgentUsageSummaries(
  usageEvents: UsageEvent[],
  agents: Agent[] = [],
  now = Date.now(),
): AgentUsageSummary[] {
  const agentNameById = new Map(agents.map(agent => [agent.id, agent.name]))

  return agents.map(agent => {
    const limits = agent.limits || {}
    const windowHours = getNumericLimit(limits, ['window_hours', 'usage_window_hours', 'windowHours'], 5)
    const tokenLimit = getNumericLimit(
      limits,
      ['token_quota', 'tokenLimit', 'token_limit', 'monthly_token_quota', 'usage_limit_tokens'],
      100000,
    )
    const spendLimit = getNumericLimit(
      limits,
      ['spend_limit_usd', 'monthly_spend_usd', 'spendLimitUsd', 'budget_usd', 'budget'],
      25,
    )

    const cutoff = now - windowHours * 60 * 60 * 1000
    let requests = 0
    let tokensUsed = 0
    let spendUsage = 0

    for (const ev of usageEvents) {
      const eventTime = new Date(ev.created_at).getTime()
      if (Number.isNaN(eventTime) || eventTime < cutoff) continue

      const matchesAgent =
        (ev.agent_id && ev.agent_id === agent.id) ||
        (!ev.agent_id && getAgentIdentity(ev, agentNameById) === agent.name)

      if (!matchesAgent) continue

      const requestCount = Math.max(0, ev.request_count || 0)
      const inputTokens = Math.max(0, ev.input_tokens || 0)
      const outputTokens = Math.max(0, ev.output_tokens || 0)
      const eventCost = Number(ev.estimated_cost) || 0

      requests += requestCount
      tokensUsed += inputTokens + outputTokens
      spendUsage += eventCost
    }

    const tokenRemaining = Math.max(tokenLimit - tokensUsed, 0)
    const spendRemaining = Math.max(spendLimit - spendUsage, 0)

    return {
      id: agent.id,
      name: agent.name,
      provider: agent.provider,
      windowHours,
      requests,
      tokensUsed: Math.round(tokensUsed),
      tokenLimit: Math.round(tokenLimit),
      tokenRemaining: Math.round(tokenRemaining),
      tokenRemainingPercent: tokenLimit > 0 ? clampPercent((tokenRemaining / tokenLimit) * 100) : 0,
      spendUsage: parseFloat(spendUsage.toFixed(4)),
      spendLimit: parseFloat(spendLimit.toFixed(2)),
      spendRemaining: parseFloat(spendRemaining.toFixed(4)),
      spendRemainingPercent: spendLimit > 0 ? clampPercent((spendRemaining / spendLimit) * 100) : 0,
    }
  }).sort((a, b) => {
    if (b.spendUsage !== a.spendUsage) return b.spendUsage - a.spendUsage
    if (b.tokensUsed !== a.tokensUsed) return b.tokensUsed - a.tokensUsed
    return a.name.localeCompare(b.name)
  })
}
