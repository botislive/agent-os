import { describe, expect, it } from 'vitest'
import { generateMissionPlan } from './mission-planner'

describe('generateMissionPlan', () => {
  it('keeps all fallback task assignments inside the selected agent set', () => {
    const selectedAgents = [
      { id: 'agent-codex', name: 'Codex Plus', role: 'Execution specialist' },
      { id: 'agent-antigravity', name: 'Antigravity 2.0 CLI', role: 'Rapid builder' },
    ]

    const tasks = generateMissionPlan(
      {
        title: 'Payments rollout',
        goal: 'Build payment UI, Stripe billing flow, and verification tasks.',
        template: 'Full-Stack Feature Delivery',
        agentIds: selectedAgents.map(agent => agent.id),
      },
      selectedAgents,
    )

    expect(tasks.length).toBeGreaterThan(0)
    expect(tasks.every(task => selectedAgents.some(agent => agent.id === task.agent_id))).toBe(true)
  })

  it('falls back to the single selected agent when no matching specialty exists', () => {
    const selectedAgents = [{ id: 'agent-openclaw', name: 'OpenClaw', role: 'Reviewer' }]

    const tasks = generateMissionPlan(
      {
        title: 'General mission',
        goal: 'Analyze the codebase and produce a safe execution plan.',
        template: 'Codebase Analysis',
        agentIds: selectedAgents.map(agent => agent.id),
      },
      selectedAgents,
    )

    expect(new Set(tasks.map(task => task.agent_id))).toEqual(new Set(['agent-openclaw']))
  })
})
