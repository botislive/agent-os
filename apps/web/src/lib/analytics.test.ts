import { describe, expect, it } from 'vitest'

import { calculateAnalytics, buildBudgetSummary, buildAgentUsageSummaries } from './analytics'
import type { Agent, UsageEvent } from 'shared'

const agents: Agent[] = [
  {
    id: 'agent-1',
    name: 'Codex Plus',
    role: 'Execution',
    provider: 'OpenAI CLI',
    model_or_tool: 'codex',
    status: 'idle',
    enabled: true,
    success_rate: 0,
    usage_today: 0,
    max_runtime_min: 90,
    permissions: {},
    limits: { window_hours: 5, token_quota: 2000, spend_limit_usd: 20 },
    created_at: '',
    updated_at: '',
  },
  {
    id: 'agent-2',
    name: 'OpenClaw',
    role: 'Review',
    provider: 'OpenClaw CLI',
    model_or_tool: 'openclaw',
    status: 'idle',
    enabled: true,
    success_rate: 0,
    usage_today: 0,
    max_runtime_min: 90,
    permissions: {},
    limits: { window_hours: 5, token_quota: 1000, spend_limit_usd: 10 },
    created_at: '',
    updated_at: '',
  },
]

describe('calculateAnalytics', () => {
  it('returns empty analytics when there is no usage data', () => {
    const analytics = calculateAnalytics([], agents)

    expect(analytics.totalRequests).toBe(0)
    expect(analytics.tokensUsed).toBe(0)
    expect(analytics.estimatedCost).toBe(0)
    expect(analytics.successRate).toBe(0)
    expect(analytics.agentBreakdown).toEqual([])
    expect(analytics.dailyTrends).toEqual([])
    expect(analytics.providerBreakdown).toEqual([])
  })

  it('aggregates usage from real events and sorts trends chronologically', () => {
    const usageEvents: UsageEvent[] = [
      {
        id: 'usage-1',
        mission_id: 'mission-1',
        provider: 'OpenAI',
        agent_name: 'Codex Plus',
        input_tokens: 120,
        output_tokens: 30,
        request_count: 2,
        estimated_cost: 0.25,
        status: 'success',
        created_at: '2026-05-20T08:30:00.000Z',
      },
      {
        id: 'usage-2',
        mission_id: 'mission-2',
        provider: 'Anthropic',
        agent_name: 'OpenClaw',
        input_tokens: 75,
        output_tokens: 25,
        request_count: 1,
        estimated_cost: 0.4,
        status: 'failed',
        created_at: '2026-05-19T10:15:00.000Z',
      },
    ]

    const analytics = calculateAnalytics(usageEvents, agents)

    expect(analytics.totalRequests).toBe(3)
    expect(analytics.tokensUsed).toBe(250)
    expect(analytics.estimatedCost).toBe(0.65)
    expect(analytics.successRate).toBe(67)
    expect(analytics.agentBreakdown).toEqual([
      { name: 'OpenClaw', cost: 0.4, runs: 1, successRate: 0 },
      { name: 'Codex Plus', cost: 0.25, runs: 2, successRate: 100 },
    ])
    expect(analytics.dailyTrends.map(item => item.date)).toEqual(['May 19', 'May 20'])
    expect(analytics.providerBreakdown).toEqual([
      { name: 'Anthropic', cost: 0.4, share: 62 },
      { name: 'OpenAI', cost: 0.25, share: 38 },
    ])
  })

  it('uses stable agent ids and project limits for budget summaries', () => {
    const usageEvents: UsageEvent[] = [
      {
        id: 'usage-3',
        mission_id: 'mission-3',
        project_id: 'project-1',
        agent_id: 'agent-1',
        provider: 'OpenAI',
        agent_name: 'Renamed Codex',
        input_tokens: 40,
        output_tokens: 10,
        request_count: 1,
        estimated_cost: 1.2,
        status: 'success',
        created_at: '2026-05-21T08:30:00.000Z',
      },
    ]

    const analytics = calculateAnalytics(usageEvents, agents)
    const budget = buildBudgetSummary({ token_quota: 2000, spend_limit_usd: 20 }, analytics)

    expect(analytics.agentBreakdown).toEqual([
      { name: 'Codex Plus', cost: 1.2, runs: 1, successRate: 100 },
    ])
    expect(budget).toEqual({
      tokenUsage: 50,
      tokenLimit: 2000,
      tokenRemaining: 1950,
      tokenRemainingPercent: 98,
      spendUsage: 1.2,
      spendLimit: 20,
      spendRemaining: 18.8,
      spendRemainingPercent: 94,
    })
  })

  it('builds live rolling usage summaries per agent', () => {
    const now = new Date('2026-05-21T12:00:00.000Z').getTime()
    const usageEvents: UsageEvent[] = [
      {
        id: 'usage-4',
        mission_id: 'mission-4',
        project_id: 'project-1',
        agent_id: 'agent-1',
        provider: 'OpenAI',
        agent_name: 'Codex Plus',
        input_tokens: 100,
        output_tokens: 50,
        request_count: 2,
        estimated_cost: 2,
        status: 'success',
        created_at: '2026-05-21T10:30:00.000Z',
      },
      {
        id: 'usage-5',
        mission_id: 'mission-5',
        project_id: 'project-1',
        agent_id: 'agent-2',
        provider: 'Anthropic',
        agent_name: 'OpenClaw',
        input_tokens: 30,
        output_tokens: 20,
        request_count: 1,
        estimated_cost: 0.75,
        status: 'success',
        created_at: '2026-05-21T03:30:00.000Z',
      },
    ]

    const summaries = buildAgentUsageSummaries(usageEvents, agents, now)

    expect(summaries).toEqual([
      {
        id: 'agent-1',
        name: 'Codex Plus',
        provider: 'OpenAI CLI',
        windowHours: 5,
        requests: 2,
        tokensUsed: 150,
        tokenLimit: 2000,
        tokenRemaining: 1850,
        tokenRemainingPercent: 93,
        spendUsage: 2,
        spendLimit: 20,
        spendRemaining: 18,
        spendRemainingPercent: 90,
      },
      {
        id: 'agent-2',
        name: 'OpenClaw',
        provider: 'OpenClaw CLI',
        windowHours: 5,
        requests: 0,
        tokensUsed: 0,
        tokenLimit: 1000,
        tokenRemaining: 1000,
        tokenRemainingPercent: 100,
        spendUsage: 0,
        spendLimit: 10,
        spendRemaining: 10,
        spendRemainingPercent: 100,
      },
    ])
  })
})
