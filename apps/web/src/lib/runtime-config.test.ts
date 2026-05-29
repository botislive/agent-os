import { describe, expect, it } from 'vitest'

import {
  buildAgentCatalog,
  buildRuntimeSettings,
  createSettingsPayload,
  interpolateCommandTemplate,
} from './runtime-config'
import type { Setting } from 'shared'

describe('buildRuntimeSettings', () => {
  it('maps Supabase settings into runtime config without seeded defaults', () => {
    const settings: Setting[] = [
      {
        id: '1',
        key: 'APP_SUPABASE_URL',
        value: 'https://db.example.supabase.co',
        secret: false,
        created_at: '',
        updated_at: '',
      },
      {
        id: '2',
        key: 'AGENTIC_WORKER_URL',
        value: 'http://localhost:9898',
        secret: false,
        created_at: '',
        updated_at: '',
      },
      {
        id: '3',
        key: 'GRAPHIFY_INDEX_PATH',
        value: '/graphs/main',
        secret: false,
        created_at: '',
        updated_at: '',
      },
      {
        id: '4',
        key: 'LOGSEQ_GRAPH_PATH',
        value: '/notes/logseq',
        secret: false,
        created_at: '',
        updated_at: '',
      },
      {
        id: '5',
        key: 'AGENT_HERMES_API_KEY',
        value: 'secret-hermes',
        secret: true,
        created_at: '',
        updated_at: '',
      },
      {
        id: '6',
        key: 'SAFETY_REQUIRE_APPROVAL_FOR_WRITES',
        value: 'false',
        secret: false,
        created_at: '',
        updated_at: '',
      },
    ]

    const runtime = buildRuntimeSettings(settings)

    expect(runtime.supabaseUrl).toBe('https://db.example.supabase.co')
    expect(runtime.workerUrl).toBe('http://localhost:9898')
    expect(runtime.graphifyIndexPath).toBe('/graphs/main')
    expect(runtime.logseqGraphPath).toBe('/notes/logseq')
    expect(runtime.agentKeys.hermes).toBe('secret-hermes')
    expect(runtime.requireApprovals).toBe(false)
    expect(runtime.allowTerminal).toBe(true)
  })

  it('does not treat a global Anthropic key as OpenClaw configuration', () => {
    const settings: Setting[] = [
      {
        id: '1',
        key: 'ANTHROPIC_API_KEY',
        value: 'anthropic-secret',
        secret: true,
        created_at: '',
        updated_at: '',
      },
    ]

    const runtime = buildRuntimeSettings(settings)

    expect(runtime.agentKeys.openclaw).toBe('')
  })
})

describe('createSettingsPayload', () => {
  it('serializes the settings form into upsert rows', () => {
    const payload = createSettingsPayload({
      supabaseUrl: 'https://db.example.supabase.co',
      supabaseAnonKey: 'anon-key',
      workerUrl: 'http://localhost:8787',
      graphifyIndexPath: '/graphs/main',
      logseqGraphPath: '/notes/logseq',
      requireApprovals: true,
      allowTerminal: false,
      allowGitPush: true,
      primaryAgentId: 'hermes',
      agentKeys: {
        hermes: 'h-key',
        codex_plus: 'c-key',
        openclaw: '',
        antigravity: 'a-key',
      },
    })

    expect(payload).toContainEqual({ key: 'APP_SUPABASE_URL', value: 'https://db.example.supabase.co' })
    expect(payload).toContainEqual({ key: 'APP_SUPABASE_ANON_KEY', value: 'anon-key', secret: true })
    expect(payload).toContainEqual({ key: 'SAFETY_ALLOW_TERMINAL_COMMANDS', value: 'false' })
    expect(payload).toContainEqual({ key: 'PRIMARY_AGENT_ID', value: 'hermes' })
    expect(payload).toContainEqual({ key: 'AGENT_OPENCLAW_API_KEY', value: '', secret: true })
  })
})

describe('buildAgentCatalog', () => {
  it('returns the requested primary agents in a stable order', () => {
    const catalog = buildAgentCatalog()

    expect(catalog.map(agent => agent.id)).toEqual([
      'hermes',
      'codex_plus',
      'openclaw',
      'antigravity',
      'graphify',
      'logseq',
    ])
    expect(catalog.find(agent => agent.id === 'codex_plus')?.command_template).toContain('{repoPath}')
    expect(catalog.find(agent => agent.id === 'openclaw')?.command_template).toBe(
      'openclaw agent --agent main --message {taskPrompt}',
    )
    expect(catalog.find(agent => agent.id === 'openclaw')?.provider).toBe('OpenClaw CLI')
    expect(catalog.find(agent => agent.id === 'antigravity')?.command_template).toBe(
      'agy --add-dir {repoPath} --print {taskPrompt}',
    )
  })
})

describe('interpolateCommandTemplate', () => {
  it('replaces placeholders with shell-safe quoted values', () => {
    const command = interpolateCommandTemplate(
      'hermes -z {taskPrompt}',
      {
        taskPrompt: 'Ship "settings" page',
      },
    )

    expect(command).toBe(
      `hermes -z 'Ship "settings" page'`,
    )
  })
})
