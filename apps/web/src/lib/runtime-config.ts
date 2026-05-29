import type { Setting } from 'shared'

export type PrimaryAgentId = 'hermes' | 'codex_plus' | 'openclaw' | 'antigravity'
export type AgentSecretId = PrimaryAgentId | 'graphify' | 'logseq'

export interface AgentCatalogEntry {
  id: AgentSecretId
  name: string
  provider: string
  role: string
  model_or_tool: string
  description: string
  command_template: string
}

export interface RuntimeSettingsDraft {
  supabaseUrl: string
  supabaseAnonKey: string
  workerUrl: string
  graphifyIndexPath: string
  logseqGraphPath: string
  requireApprovals: boolean
  allowTerminal: boolean
  allowGitPush: boolean
  primaryAgentId: PrimaryAgentId
  agentKeys: Record<PrimaryAgentId, string>
}

const settingAliases: Record<string, string[]> = {
  APP_SUPABASE_URL: ['APP_SUPABASE_URL', 'VITE_SUPABASE_URL'],
  APP_SUPABASE_ANON_KEY: ['APP_SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY'],
  AGENTIC_WORKER_URL: ['AGENTIC_WORKER_URL'],
  GRAPHIFY_INDEX_PATH: ['GRAPHIFY_INDEX_PATH'],
  LOGSEQ_GRAPH_PATH: ['LOGSEQ_GRAPH_PATH'],
  SAFETY_REQUIRE_APPROVAL_FOR_WRITES: ['SAFETY_REQUIRE_APPROVAL_FOR_WRITES'],
  SAFETY_ALLOW_TERMINAL_COMMANDS: ['SAFETY_ALLOW_TERMINAL_COMMANDS'],
  SAFETY_ALLOW_GIT_PUSH: ['SAFETY_ALLOW_GIT_PUSH'],
  PRIMARY_AGENT_ID: ['PRIMARY_AGENT_ID'],
  AGENT_HERMES_API_KEY: ['AGENT_HERMES_API_KEY', 'HERMES_API_KEY'],
  AGENT_CODEX_PLUS_API_KEY: ['AGENT_CODEX_PLUS_API_KEY', 'CODEX_CLI_TOKEN', 'OPENAI_API_KEY'],
  AGENT_OPENCLAW_API_KEY: ['AGENT_OPENCLAW_API_KEY', 'OPENCLAW_API_KEY'],
  AGENT_ANTIGRAVITY_API_KEY: ['AGENT_ANTIGRAVITY_API_KEY', 'ANTIGRAVITY_TOKEN', 'MINIMAX_API_KEY'],
}

function findSettingValue(settings: Setting[], key: keyof typeof settingAliases): string {
  for (const alias of settingAliases[key]) {
    const match = settings.find(setting => setting.key === alias)
    if (match && match.value.trim().length > 0) {
      return match.value
    }
  }

  return ''
}

function parseBoolean(value: string, fallback: boolean): boolean {
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

function shellQuote(value: string): string {
  if (value.length === 0) return "''"
  return `'${value.replace(/'/g, `'\"'\"'`)}'`
}

export function buildRuntimeSettings(settings: Setting[]): RuntimeSettingsDraft {
  const primaryAgentValue = findSettingValue(settings, 'PRIMARY_AGENT_ID')
  const primaryAgentId: PrimaryAgentId =
    primaryAgentValue === 'codex_plus' ||
    primaryAgentValue === 'openclaw' ||
    primaryAgentValue === 'antigravity'
      ? primaryAgentValue
      : 'hermes'

  return {
    supabaseUrl: findSettingValue(settings, 'APP_SUPABASE_URL'),
    supabaseAnonKey: findSettingValue(settings, 'APP_SUPABASE_ANON_KEY'),
    workerUrl: findSettingValue(settings, 'AGENTIC_WORKER_URL') || 'http://localhost:8787',
    graphifyIndexPath: findSettingValue(settings, 'GRAPHIFY_INDEX_PATH'),
    logseqGraphPath: findSettingValue(settings, 'LOGSEQ_GRAPH_PATH'),
    requireApprovals: parseBoolean(findSettingValue(settings, 'SAFETY_REQUIRE_APPROVAL_FOR_WRITES'), true),
    allowTerminal: parseBoolean(findSettingValue(settings, 'SAFETY_ALLOW_TERMINAL_COMMANDS'), true),
    allowGitPush: parseBoolean(findSettingValue(settings, 'SAFETY_ALLOW_GIT_PUSH'), false),
    primaryAgentId,
    agentKeys: {
      hermes: findSettingValue(settings, 'AGENT_HERMES_API_KEY'),
      codex_plus: findSettingValue(settings, 'AGENT_CODEX_PLUS_API_KEY'),
      openclaw: findSettingValue(settings, 'AGENT_OPENCLAW_API_KEY'),
      antigravity: findSettingValue(settings, 'AGENT_ANTIGRAVITY_API_KEY'),
    },
  }
}

export function createSettingsPayload(settings: RuntimeSettingsDraft): Array<{ key: string; value: string; secret?: boolean }> {
  return [
    { key: 'APP_SUPABASE_URL', value: settings.supabaseUrl },
    { key: 'APP_SUPABASE_ANON_KEY', value: settings.supabaseAnonKey, secret: true },
    { key: 'AGENTIC_WORKER_URL', value: settings.workerUrl },
    { key: 'GRAPHIFY_INDEX_PATH', value: settings.graphifyIndexPath },
    { key: 'LOGSEQ_GRAPH_PATH', value: settings.logseqGraphPath },
    { key: 'SAFETY_REQUIRE_APPROVAL_FOR_WRITES', value: String(settings.requireApprovals) },
    { key: 'SAFETY_ALLOW_TERMINAL_COMMANDS', value: String(settings.allowTerminal) },
    { key: 'SAFETY_ALLOW_GIT_PUSH', value: String(settings.allowGitPush) },
    { key: 'PRIMARY_AGENT_ID', value: settings.primaryAgentId },
    { key: 'AGENT_HERMES_API_KEY', value: settings.agentKeys.hermes, secret: true },
    { key: 'AGENT_CODEX_PLUS_API_KEY', value: settings.agentKeys.codex_plus, secret: true },
    { key: 'AGENT_OPENCLAW_API_KEY', value: settings.agentKeys.openclaw, secret: true },
    { key: 'AGENT_ANTIGRAVITY_API_KEY', value: settings.agentKeys.antigravity, secret: true },
  ]
}

export function buildAgentCatalog(): AgentCatalogEntry[] {
  return [
    {
      id: 'hermes',
      name: 'Hermes Agent',
      provider: 'External CLI',
      role: 'Primary orchestrator and planner',
      model_or_tool: 'hermes',
      description: 'Owns mission planning, task routing, and final synthesis across the workflow.',
      command_template: 'hermes -z {taskPrompt}',
    },
    {
      id: 'codex_plus',
      name: 'Codex Plus',
      provider: 'OpenAI CLI',
      role: 'Execution and code modification specialist',
      model_or_tool: 'codex',
      description: 'Applies code changes, runs builds, and performs local verification inside the target repo.',
      command_template: 'codex exec --skip-git-repo-check -C {repoPath} {taskPrompt}',
    },
    {
      id: 'openclaw',
      name: 'OpenClaw',
      provider: 'OpenClaw CLI',
      role: 'Deep review and reasoning specialist',
      model_or_tool: 'openclaw',
      description: 'Handles analysis-heavy tasks and review loops through the user’s existing OpenClaw gateway/profile.',
      command_template: 'openclaw agent --agent main --message {taskPrompt}',
    },
    {
      id: 'antigravity',
      name: 'Antigravity 2.0 CLI',
      provider: 'Minimax CLI',
      role: 'Rapid builder and UI shipper',
      model_or_tool: 'antigravity-2.0',
      description: 'Builds interfaces, accelerates implementation, and handles fast patch-style tasks.',
      command_template: 'agy --add-dir {repoPath} --print {taskPrompt}',
    },
    {
      id: 'graphify',
      name: 'Graphify',
      provider: 'Local integration',
      role: 'Repository graph indexer',
      model_or_tool: 'graphify',
      description: 'Indexes the workspace and writes graph artifacts that the dashboard can ingest.',
      command_template: 'graphify scan {repoPath}',
    },
    {
      id: 'logseq',
      name: 'Logseq',
      provider: 'Local integration',
      role: 'Long-term memory graph',
      model_or_tool: 'logseq',
      description: 'Imports project notes and exports memory summaries back into your local graph.',
      command_template: 'logseq sync {logseqGraphPath}',
    },
  ]
}

export function interpolateCommandTemplate(
  template: string,
  values: Record<string, string | undefined>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, token: string) => {
    const value = values[token] ?? ''
    return shellQuote(value)
  })
}
