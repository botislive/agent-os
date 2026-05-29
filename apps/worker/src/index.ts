import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import fs from 'fs/promises'
import path from 'path'
import { exec, spawn } from 'child_process'
import { promisify } from 'util'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { fileURLToPath } from 'url'
import type { Agent, Mission, Task } from 'shared'

const execAsync = promisify(exec)

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, '../../../.env') })
dotenv.config({ path: path.resolve(__dirname, '../../.env') })
dotenv.config()

const PORT = Number(process.env.PORT || 8787)
const runningMissions = new Set<string>()

const DANGEROUS_COMMANDS = [
  'rm -rf',
  'mkfs',
  'shutdown',
  'reboot',
  'halt',
  'poweroff',
  ':(){:|:&};:',
]

const HIGH_RISK_PATTERNS = [
  'git push',
  'npm publish',
  'pnpm publish',
  'yarn publish',
  'supabase db push',
  'supabase migration',
  'rm ',
  'mv ',
  'cp ',
  'chmod ',
]

type RuntimeConfig = {
  supabaseUrl: string
  serviceRoleKey: string
  workerUrl: string
  graphifyIndexPath: string
  logseqGraphPath: string
  primaryAgentId: string
  requireApprovals: boolean
  allowTerminal: boolean
  allowGitPush: boolean
  agentKeys: {
    hermes: string
    codex_plus: string
    openclaw: string
    antigravity: string
  }
}

type ToolStatus = {
  available: boolean
  details: string
}

type PlannerAgentSummary = {
  id: string
  name: string
  role: string
}

type PlannerTask = {
  title: string
  description: string
  estimated_min: number
  order_index: number
  agent_id?: string
}

type RepoFileSummary = {
  path: string
  sizeBytes: number
  sizeLabel: string
  tokens: number
}

type ProcessCaptureResult = {
  code: number | null
  stdout: string
  stderr: string
  error?: NodeJS.ErrnoException
}

type DirectoryPickerResult =
  | {
      cancelled: false
      path: string
      method: string
    }
  | {
      cancelled: true
      method?: string
    }

type SettingsRow = {
  key: string
  value: string
}

type PlanRequestBody = {
  title?: string
  goal?: string
  template?: string
  project_id?: string
  selected_agent_ids?: string[]
  available_agents?: PlannerAgentSummary[]
}

type MissionRunRequestBody = {
  restartFromCheckpoint?: boolean
}

const baseSupabaseUrl =
  process.env.APP_SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  ''
const baseServiceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.APP_SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''

const supabase =
  baseSupabaseUrl && baseServiceRoleKey
    ? createClient(baseSupabaseUrl, baseServiceRoleKey)
    : null

const app = express()
app.use(cors())
app.use(express.json())

function ensureSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set APP_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.')
  }

  return supabase
}

async function checkBinary(command: string): Promise<string | null> {
  try {
    const { stdout } = await execAsync(`command -v ${command}`)
    const trimmed = stdout.trim()
    return trimmed.length > 0 ? trimmed : null
  } catch {
    return null
  }
}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

async function getSettingsMap() {
  if (!supabase) {
    return new Map<string, string>()
  }

  const { data, error } = await supabase.from('settings').select('key, value')
  if (error || !data) {
    return new Map<string, string>()
  }

  return new Map<string, string>((data as SettingsRow[]).map(entry => [entry.key, entry.value]))
}

function readSetting(settings: Map<string, string>, keys: string[], fallback = '') {
  for (const key of keys) {
    const settingValue = settings.get(key)
    if (settingValue !== undefined && settingValue.trim().length > 0) {
      return settingValue
    }

    const envValue = process.env[key]
    if (envValue !== undefined && envValue.trim().length > 0) {
      return envValue
    }
  }

  return fallback
}

async function getRuntimeConfig(): Promise<RuntimeConfig> {
  const settings = await getSettingsMap()

  return {
    supabaseUrl: readSetting(settings, ['APP_SUPABASE_URL', 'VITE_SUPABASE_URL'], baseSupabaseUrl),
    serviceRoleKey: readSetting(
      settings,
      ['SUPABASE_SERVICE_ROLE_KEY', 'APP_SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY'],
      baseServiceRoleKey,
    ),
    workerUrl: readSetting(settings, ['AGENTIC_WORKER_URL'], `http://localhost:${PORT}`),
    graphifyIndexPath: readSetting(settings, ['GRAPHIFY_INDEX_PATH'], ''),
    logseqGraphPath: readSetting(settings, ['LOGSEQ_GRAPH_PATH'], ''),
    primaryAgentId: readSetting(settings, ['PRIMARY_AGENT_ID'], 'hermes'),
    requireApprovals: parseBoolean(readSetting(settings, ['SAFETY_REQUIRE_APPROVAL_FOR_WRITES']), true),
    allowTerminal: parseBoolean(readSetting(settings, ['SAFETY_ALLOW_TERMINAL_COMMANDS']), true),
    allowGitPush: parseBoolean(readSetting(settings, ['SAFETY_ALLOW_GIT_PUSH']), false),
    agentKeys: {
      hermes: readSetting(settings, ['AGENT_HERMES_API_KEY', 'HERMES_API_KEY']),
      codex_plus: readSetting(settings, ['AGENT_CODEX_PLUS_API_KEY', 'CODEX_CLI_TOKEN', 'OPENAI_API_KEY']),
      openclaw: readSetting(settings, ['AGENT_OPENCLAW_API_KEY', 'OPENCLAW_API_KEY']),
      antigravity: readSetting(settings, ['AGENT_ANTIGRAVITY_API_KEY', 'ANTIGRAVITY_TOKEN', 'MINIMAX_API_KEY']),
    },
  }
}

function shellQuote(value: string) {
  if (!value) return "''"
  return `'${value.replace(/'/g, `'\"'\"'`)}'`
}

function interpolateCommandTemplate(template: string, values: Record<string, string | undefined>) {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, token: string) => shellQuote(values[token] ?? ''))
}

function isDangerousCommand(command: string) {
  const normalized = command.toLowerCase()
  return DANGEROUS_COMMANDS.some(pattern => normalized.includes(pattern))
}

function requiresApproval(command: string, allowGitPush: boolean) {
  const normalized = command.toLowerCase()

  if (!allowGitPush && normalized.includes('git push')) {
    return true
  }

  return HIGH_RISK_PATTERNS.some(pattern => normalized.includes(pattern))
}

function inferAgentKey(agent: Pick<Agent, 'name' | 'model_or_tool'>) {
  const probe = `${agent.name} ${agent.model_or_tool}`.toLowerCase()

  if (probe.includes('hermes')) return 'hermes'
  if (probe.includes('codex')) return 'codex_plus'
  if (probe.includes('openclaw')) return 'openclaw'
  if (probe.includes('antigravity')) return 'antigravity'

  return null
}

function resolveCommandTemplate(agent: Pick<Agent, 'name' | 'model_or_tool' | 'command_template'>) {
  const configuredTemplate = (agent.command_template || '').trim()
  const normalizedTemplate = configuredTemplate.toLowerCase()
  const key = inferAgentKey(agent)

  if (key === 'hermes') {
    // Hermes runs inside the repo via the worker's cwd. Passing repoPath as an
    // argument makes Hermes treat it like a subcommand and abort.
    if (!configuredTemplate.includes('{taskPrompt}') || configuredTemplate.includes('{repoPath}')) {
      return 'hermes -z {taskPrompt}'
    }
  }

  if (key === 'openclaw') {
    // OpenClaw is configured locally as a gateway-driven CLI on this machine.
    // Older saved templates used root-command flags such as `--repo` and
    // `--instruction`, or forced `--local`. OpenClaw already runs in the repo
    // via the worker's cwd and the supported mission entrypoint is the
    // gateway/profile-backed `openclaw agent --message ...` form.
    if (
      !configuredTemplate.includes('{taskPrompt}') ||
      configuredTemplate.includes('{repoPath}') ||
      normalizedTemplate.includes('--local') ||
      normalizedTemplate.includes('--repo') ||
      normalizedTemplate.includes('--instruction') ||
      !normalizedTemplate.includes('openclaw agent') ||
      !normalizedTemplate.includes('--message')
    ) {
      return 'openclaw agent --agent main --message {taskPrompt}'
    }
  }

  if (key === 'antigravity') {
    // Older saved Antigravity rows still point at deprecated `antigravity*`
    // launchers. The supported local entrypoint on this machine is `agy`.
    if (
      !configuredTemplate.includes('{taskPrompt}') ||
      !configuredTemplate.includes('{repoPath}') ||
      normalizedTemplate.includes('antigravity ') ||
      normalizedTemplate.includes('antigravity2') ||
      !normalizedTemplate.includes('agy') ||
      !normalizedTemplate.includes('--add-dir') ||
      !normalizedTemplate.includes('--print')
    ) {
      return 'agy --add-dir {repoPath} --print {taskPrompt}'
    }
  }

  return configuredTemplate || '{taskPrompt}'
}

function getAgentEnvironment(agent: Pick<Agent, 'name' | 'model_or_tool'>, config: RuntimeConfig) {
  const env: Record<string, string> = {}
  const key = inferAgentKey(agent)

  if (key === 'hermes' || key === 'openclaw') {
    // These CLIs are launched through shell startup that depends on nvm.
    // The Codex desktop runtime leaks npm_config_prefix into child shells,
    // which makes nvm abort before the CLI can be resolved.
    env.npm_config_prefix = ''
    env.NPM_CONFIG_PREFIX = ''
  }

  if (key === 'hermes') {
    if (config.agentKeys.hermes) {
      env.HERMES_API_KEY = config.agentKeys.hermes
    }
  }

  if (key === 'codex_plus' && config.agentKeys.codex_plus) {
    env.CODEX_CLI_TOKEN = config.agentKeys.codex_plus
    env.OPENAI_API_KEY = config.agentKeys.codex_plus
  }

  if (key === 'openclaw' && config.agentKeys.openclaw) {
    env.OPENCLAW_API_KEY = config.agentKeys.openclaw
    env.ANTHROPIC_API_KEY = config.agentKeys.openclaw
  }

  if (key === 'antigravity' && config.agentKeys.antigravity) {
    env.ANTIGRAVITY_TOKEN = config.agentKeys.antigravity
    env.MINIMAX_API_KEY = config.agentKeys.antigravity
  }

  env.GRAPHIFY_INDEX_PATH = config.graphifyIndexPath
  env.LOGSEQ_GRAPH_PATH = config.logseqGraphPath

  return env
}

async function ensureDirectory(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true })
}

async function listRepoFiles(repoPath: string, limit = 80) {
  try {
    const { stdout } = await execAsync(
      `cd ${shellQuote(repoPath)} && rg --files -g '!node_modules' -g '!dist' -g '!.tanstack' -g '!coverage' -g '!build' | head -n ${limit}`,
    )
    return stdout
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)}KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
}

async function buildRepoFileSummaries(repoPath: string, limit = 24): Promise<RepoFileSummary[]> {
  const filePaths = await listRepoFiles(repoPath, limit)
  const summaries = await Promise.all(
    filePaths.map(async filePath => {
      try {
        const absolutePath = path.join(repoPath, filePath)
        const stats = await fs.stat(absolutePath)
        const sizeBytes = stats.size

        return {
          path: filePath,
          sizeBytes,
          sizeLabel: formatBytes(sizeBytes),
          tokens: Math.max(1, Math.round(sizeBytes / 4)),
        }
      } catch {
        return {
          path: filePath,
          sizeBytes: 0,
          sizeLabel: '0B',
          tokens: 1,
        }
      }
    }),
  )

  return summaries
}

async function pathExists(targetPath: string) {
  if (!targetPath) return false
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

async function runProcessCapture(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<ProcessCaptureResult> {
  return new Promise(resolve => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let stdout = ''
    let stderr = ''
    let spawnError: NodeJS.ErrnoException | undefined

    child.stdout.on('data', chunk => {
      stdout += chunk.toString()
    })

    child.stderr.on('data', chunk => {
      stderr += chunk.toString()
    })

    child.on('error', error => {
      spawnError = error
    })

    child.on('close', code => {
      resolve({
        code,
        stdout,
        stderr,
        error: spawnError,
      })
    })
  })
}

function getLastOutputLine(output: string) {
  return output
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .at(-1)
}

function isUserCancelledPicker(result: ProcessCaptureResult) {
  if (result.code === 0 && !getLastOutputLine(result.stdout)) {
    return true
  }

  return /cancel(?:led)?|user canceled|-128/i.test(result.stderr)
}

async function pickDirectoryFromSystem(): Promise<DirectoryPickerResult> {
  const prompt = 'Select a project directory'
  const attempts: Array<{ method: string; command: string; args: string[] }> = []
  const homeDir = process.env.HOME || process.cwd()

  if (process.platform === 'darwin') {
    attempts.push({
      method: 'osascript',
      command: 'osascript',
      args: [
        '-e',
        `set chosenFolder to choose folder with prompt "${prompt}"`,
        '-e',
        'POSIX path of chosenFolder',
      ],
    })
  } else if (process.platform === 'win32') {
    attempts.push({
      method: 'powershell',
      command: 'powershell.exe',
      args: [
        '-NoProfile',
        '-Command',
        [
          'Add-Type -AssemblyName System.Windows.Forms;',
          '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog;',
          `$dialog.Description = '${prompt}';`,
          '$dialog.UseDescriptionForTitle = $true;',
          'if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {',
          '  [Console]::Out.WriteLine($dialog.SelectedPath)',
          '}',
        ].join(' '),
      ],
    })
  } else {
    attempts.push(
      {
        method: 'zenity',
        command: 'zenity',
        args: ['--file-selection', '--directory', '--title', prompt],
      },
      {
        method: 'kdialog',
        command: 'kdialog',
        args: ['--getexistingdirectory', homeDir, '--title', prompt],
      },
      {
        method: 'yad',
        command: 'yad',
        args: ['--file-selection', '--directory', '--title', prompt],
      },
    )
  }

  attempts.push({
    method: 'python-tkinter',
    command: 'python3',
    args: [
      '-c',
      [
        'import tkinter as tk',
        'from tkinter import filedialog',
        'root = tk.Tk()',
        'root.withdraw()',
        'root.attributes("-topmost", True)',
        `selected = filedialog.askdirectory(title=${JSON.stringify(prompt)})`,
        'print(selected)',
      ].join('; '),
    ],
  })

  const failures: string[] = []

  for (const attempt of attempts) {
    const result = await runProcessCapture(attempt.command, attempt.args, { env: process.env })

    if (result.error?.code === 'ENOENT') {
      failures.push(`${attempt.method}: unavailable`)
      continue
    }

    if (isUserCancelledPicker(result)) {
      return { cancelled: true, method: attempt.method }
    }

    const selectedPath = getLastOutputLine(result.stdout)
    if (!selectedPath) {
      failures.push(
        `${attempt.method}: ${result.stderr.trim() || `exit code ${String(result.code ?? 'unknown')}`}`,
      )
      continue
    }

    try {
      const stats = await fs.stat(selectedPath)
      if (!stats.isDirectory()) {
        failures.push(`${attempt.method}: selected path is not a directory`)
        continue
      }

      return {
        cancelled: false,
        path: selectedPath,
        method: attempt.method,
      }
    } catch (error) {
      failures.push(
        `${attempt.method}: ${error instanceof Error ? error.message : 'unable to access selected directory'}`,
      )
    }
  }

  throw new Error(
    failures.length > 0
      ? `Unable to open a directory picker. ${failures.join(' | ')}`
      : 'Unable to open a directory picker on this system.',
  )
}

function classifyGraphNode(filePath: string) {
  if (filePath.includes('/routes/') || filePath.includes('/api/') || filePath.includes('route.ts')) return 'API'
  if (filePath.endsWith('.sql') || filePath.includes('supabase/')) return 'Database'
  if (filePath.endsWith('.md') || filePath.endsWith('.mdx')) return 'Document'
  return 'File'
}

async function importLogseqPages(projectId: string, graphPath: string) {
  if (!graphPath) {
    throw new Error('LOGSEQ_GRAPH_PATH is not configured.')
  }

  const client = ensureSupabase()
  const directories = ['pages', 'journals']
  const markdownFiles: string[] = []

  for (const directory of directories) {
    const root = path.join(graphPath, directory)
    try {
      const entries = await fs.readdir(root, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith('.md')) {
          markdownFiles.push(path.join(root, entry.name))
        }
      }
    } catch {
      continue
    }
  }

  const recentFiles = markdownFiles.slice(0, 25)
  const rows = []

  for (const filePath of recentFiles) {
    const content = (await fs.readFile(filePath, 'utf8')).trim()
    if (!content) continue

    const firstHeading = content
      .split('\n')
      .find(line => line.startsWith('# '))
      ?.replace(/^#\s+/, '')
      .trim()

    const tags = Array.from(new Set([...content.matchAll(/#([a-zA-Z0-9/_-]+)/g)].map(match => match[1]))).slice(0, 8)

    rows.push({
      project_id: projectId,
      title: firstHeading || path.basename(filePath, '.md'),
      content: content.slice(0, 12000),
      source: 'Logseq',
      scope: 'project',
      tags,
      pinned: false,
    })
  }

  await client.from('memories').delete().eq('project_id', projectId).eq('source', 'Logseq')
  if (rows.length > 0) {
    await client.from('memories').insert(rows)
  }

  return rows.length
}

async function exportLogseqPage(projectId: string, graphPath: string) {
  if (!graphPath) {
    throw new Error('LOGSEQ_GRAPH_PATH is not configured.')
  }

  const client = ensureSupabase()
  const { data: memories, error } = await client
    .from('memories')
    .select('title, content, tags, source, created_at')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    throw error
  }

  const pagesDir = path.join(graphPath, 'pages', 'Agent OS')
  await ensureDirectory(pagesDir)

  const filePath = path.join(pagesDir, `${projectId}.md`)
  const markdown = [
    '# Agent OS Memory Export',
    '',
    `exported-at:: ${new Date().toISOString()}`,
    '',
    ...(memories || []).flatMap(memory => [
      `## ${memory.title}`,
      `source:: ${memory.source}`,
      `tags:: ${(memory.tags || []).join(', ')}`,
      '',
      memory.content,
      '',
    ]),
  ].join('\n')

  await fs.writeFile(filePath, markdown, 'utf8')
  return filePath
}

async function syncProjectGraph(projectId: string) {
  const client = ensureSupabase()
  const { data: project, error: projectError } = await client
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .single()

  if (projectError || !project) {
    throw projectError || new Error('Project not found.')
  }

  const repoPath = project.repo_path || process.cwd()
  const filePaths = await listRepoFiles(repoPath)

  const [{ data: agents }, { data: missions }, { data: memories }, { data: tasks }] = await Promise.all([
    client.from('agents').select('*').order('name'),
    client.from('missions').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).limit(24),
    client.from('memories').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).limit(24),
    client.from('tasks').select('*'),
  ])

  await client.from('graph_nodes').delete().eq('project_id', projectId)

  const nodesToInsert = [
    ...filePaths.map(filePath => ({
      project_id: projectId,
      label: path.basename(filePath),
      type: classifyGraphNode(filePath),
      path: filePath,
      description: `Workspace file: ${filePath}`,
      metadata: { path: filePath },
    })),
    ...(agents || []).map(agent => ({
      project_id: projectId,
      label: agent.name,
      type: 'Agent',
      path: null,
      description: agent.role,
      metadata: { provider: agent.provider, tool: agent.model_or_tool },
    })),
    ...(missions || []).map(mission => ({
      project_id: projectId,
      label: mission.title,
      type: 'Mission',
      path: null,
      description: mission.goal,
      metadata: { status: mission.status, priority: mission.priority },
    })),
    ...(memories || []).map(memory => ({
      project_id: projectId,
      label: memory.title,
      type: 'Memory',
      path: null,
      description: memory.content.slice(0, 180),
      metadata: { source: memory.source, scope: memory.scope },
    })),
  ]

  const { data: insertedNodes, error: insertError } = await client
    .from('graph_nodes')
    .insert(nodesToInsert)
    .select('id, label, type')

  if (insertError) {
    throw insertError
  }

  const nodeMap = new Map((insertedNodes || []).map(node => [`${node.type}:${node.label}`, node.id]))
  const taskList = (tasks || []) as Task[]
  const missionList = (missions || []) as Mission[]

  const graphEdges = []

  for (const task of taskList) {
    const mission = missionList.find(item => item.id === task.mission_id)
    const agent = (agents || []).find(item => item.id === task.agent_id)
    if (!mission || !agent) continue

    const fromId = nodeMap.get(`Agent:${agent.name}`)
    const toId = nodeMap.get(`Mission:${mission.title}`)
    if (fromId && toId) {
      graphEdges.push({
        from_id: fromId,
        to_id: toId,
        label: task.title,
        type: 'assigned_to',
      })
    }
  }

  for (const memory of memories || []) {
    if (!memory.mission_id) continue
    const mission = missionList.find(item => item.id === memory.mission_id)
    if (!mission) continue

    const fromId = nodeMap.get(`Mission:${mission.title}`)
    const toId = nodeMap.get(`Memory:${memory.title}`)
    if (fromId && toId) {
      graphEdges.push({
        from_id: fromId,
        to_id: toId,
        label: 'captures',
        type: 'captures',
      })
    }
  }

  if (graphEdges.length > 0) {
    await client.from('graph_edges').insert(graphEdges)
  }

  return {
    repoPath,
    nodeCount: insertedNodes?.length || 0,
    edgeCount: graphEdges.length,
  }
}

async function insertLog(missionId: string, level: string, source: string, message: string) {
  if (!supabase) return
  if (!message.trim()) return

  try {
    await supabase.from('logs').insert({
      mission_id: missionId,
      level,
      source,
      message: message.slice(0, 12000),
      metadata: {},
    })
  } catch {
    // Ad-hoc commands and bootstrap probes may not be tied to a mission row.
  }
}

async function insertAgentMessage(missionId: string, agentId: string | null, content: string, type: string) {
  if (!supabase) return
  try {
    await supabase.from('agent_messages').insert({
      mission_id: missionId,
      from_agent_id: agentId,
      content: content.slice(0, 12000),
      type,
    })
  } catch {
    // Ignore best-effort message failures.
  }
}

async function setMissionStatus(missionId: string, updates: Record<string, unknown>) {
  if (!supabase) return
  await supabase.from('missions').update(updates).eq('id', missionId)
}

async function setTaskStatus(taskId: string, updates: Record<string, unknown>) {
  if (!supabase) return
  await supabase.from('tasks').update(updates).eq('id', taskId)
}

function getResumeTaskIndex(tasks: Task[]) {
  let resumeIndex = 0

  for (let index = 0; index < tasks.length; index++) {
    if (tasks[index]?.status === 'completed') {
      resumeIndex = index + 1
    } else {
      break
    }
  }

  return resumeIndex
}

async function waitForApproval(approvalId: string, missionId: string) {
  const client = ensureSupabase()

  for (let attempt = 0; attempt < 300; attempt++) {
    const { data: approval } = await client.from('approvals').select('status').eq('id', approvalId).single()
    if (approval?.status === 'approved') {
      return true
    }

    if (approval?.status === 'rejected') {
      return false
    }

    const { data: mission } = await client.from('missions').select('status').eq('id', missionId).single()
    if (mission?.status === 'draft') {
      return false
    }

    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  return false
}

async function runShellCommand(
  command: string,
  cwd: string,
  env: Record<string, string>,
  missionId: string,
  source: string,
) {
  return new Promise<{ exitCode: number; stdout: string; stderr: string }>((resolve, reject) => {
    const mergedEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ...env,
    }

    for (const [key, value] of Object.entries(env)) {
      if (value === '') {
        delete mergedEnv[key]
      }
    }

    const child = spawn('bash', ['-lc', command], {
      cwd,
      env: mergedEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let stdout = ''
    let stderr = ''

    child.stdout.on('data', chunk => {
      const text = chunk.toString()
      stdout += text
      void insertLog(missionId, 'info', source, text.trim())
    })

    child.stderr.on('data', chunk => {
      const text = chunk.toString()
      stderr += text
      void insertLog(missionId, 'warning', source, text.trim())
    })

    child.on('error', reject)
    child.on('close', exitCode => resolve({ exitCode: exitCode ?? 1, stdout, stderr }))
  })
}

function clampEstimate(value: unknown) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 20
  return Math.max(10, Math.min(180, Math.round(value)))
}

function extractJsonPayload(rawOutput: string) {
  const trimmed = rawOutput.trim()
  if (!trimmed) return null

  try {
    return JSON.parse(trimmed)
  } catch {
    // fall through
  }

  const fenceMatches = [...rawOutput.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
  for (const match of fenceMatches) {
    const fenced = match[1]?.trim()
    if (!fenced) continue
    try {
      return JSON.parse(fenced)
    } catch {
      // continue scanning
    }
  }

  const objectStart = rawOutput.indexOf('{')
  const objectEnd = rawOutput.lastIndexOf('}')
  if (objectStart >= 0 && objectEnd > objectStart) {
    const objectSlice = rawOutput.slice(objectStart, objectEnd + 1)
    try {
      return JSON.parse(objectSlice)
    } catch {
      // fall through
    }
  }

  const arrayStart = rawOutput.indexOf('[')
  const arrayEnd = rawOutput.lastIndexOf(']')
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    const arraySlice = rawOutput.slice(arrayStart, arrayEnd + 1)
    try {
      return JSON.parse(arraySlice)
    } catch {
      return null
    }
  }

  return null
}

function resolveAgentId(
  hint: unknown,
  availableAgents: PlannerAgentSummary[],
  selectedAgentIds: string[],
  fallbackAgentId: string | undefined,
) {
  if (typeof hint !== 'string') {
    return fallbackAgentId
  }

  const normalizedHint = hint.trim().toLowerCase()
  if (!normalizedHint) {
    return fallbackAgentId
  }

  const idMatch = availableAgents.find(agent => agent.id === hint)
  if (idMatch) {
    return idMatch.id
  }

  const selectedNamedMatch = availableAgents.find(
    agent =>
      selectedAgentIds.includes(agent.id) &&
      `${agent.name} ${agent.role}`.toLowerCase().includes(normalizedHint),
  )
  if (selectedNamedMatch) {
    return selectedNamedMatch.id
  }

  const anyNamedMatch = availableAgents.find(agent =>
    `${agent.name} ${agent.role}`.toLowerCase().includes(normalizedHint),
  )
  if (anyNamedMatch) {
    return anyNamedMatch.id
  }

  return fallbackAgentId
}

function normalizePlannerTasks(
  payload: unknown,
  availableAgents: PlannerAgentSummary[],
  selectedAgentIds: string[],
  fallbackAgentId: string | undefined,
): PlannerTask[] {
  const rawTasks = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { tasks?: unknown[] }).tasks)
      ? (payload as { tasks: unknown[] }).tasks
      : []

  const tasks: PlannerTask[] = []
  for (const candidate of rawTasks) {
    if (!candidate || typeof candidate !== 'object') continue
    const entry = candidate as Record<string, unknown>
    const title = typeof entry.title === 'string' ? entry.title.trim() : ''
    if (!title) continue

    const description =
      (typeof entry.description === 'string' && entry.description.trim()) ||
      (typeof entry.details === 'string' && entry.details.trim()) ||
      (typeof entry.summary === 'string' && entry.summary.trim()) ||
      `Execute ${title.toLowerCase()} and record outcomes in mission artifacts.`

    const estimatedMin = clampEstimate(entry.estimated_min ?? entry.estimatedMin ?? entry.duration_min ?? entry.durationMin)
    const agentId = resolveAgentId(
      entry.agent_id ?? entry.agentId ?? entry.agent ?? entry.owner ?? entry.assignee,
      availableAgents,
      selectedAgentIds,
      fallbackAgentId,
    )

    tasks.push({
      title,
      description,
      estimated_min: estimatedMin,
      order_index: tasks.length,
      agent_id: agentId,
    })
  }

  return tasks
}

function buildHermesPlanningPrompt(input: {
  title: string
  goal: string
  template: string
  availableAgents: PlannerAgentSummary[]
  selectedAgentIds: string[]
}) {
  const roster = input.availableAgents
    .map(agent => `- ${agent.id}: ${agent.name} (${agent.role})`)
    .join('\n')

  return [
    'You are Hermes, the mission orchestrator for Agent OS.',
    'Create a concrete execution plan for the mission below.',
    '',
    `Mission title: ${input.title}`,
    `Mission template: ${input.template}`,
    `Mission goal: ${input.goal}`,
    `Selected agents: ${input.selectedAgentIds.join(', ') || 'none specified'}`,
    'Available agents:',
    roster || '- none available',
    '',
    'Return ONLY valid JSON (no markdown, no prose) in this exact shape:',
    '{"tasks":[{"title":"...","description":"...","estimated_min":20,"agent":"agent id or agent name"}]}',
    '',
    'Rules:',
    '- Return 4 to 8 tasks, ordered from planning to implementation to verification.',
    '- Each task title must be specific and action-oriented.',
    '- Each description must describe concrete work and expected result.',
    '- estimated_min must be a realistic integer between 10 and 180.',
    '- Assign every task to one of the selected agents only.',
    '- Never reference or assign an agent outside the selected agent list.',
  ].join('\n')
}

function parseUsageNumber(value: string | undefined) {
  if (!value) return null

  const normalized = value.replace(/[$,]/g, '').trim()
  if (!normalized) return null

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function extractUsageMetric(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    const parsed = parseUsageNumber(match?.[1])
    if (parsed !== null) {
      return parsed
    }
  }

  return null
}

function parseUsageTelemetry(stdout: string, stderr: string) {
  const combined = `${stdout}\n${stderr}`

  const inputTokens =
    extractUsageMetric(combined, [
      /input[_\s-]*tokens?["'\s:=]+([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /prompt[_\s-]*tokens?["'\s:=]+([0-9][0-9,]*(?:\.[0-9]+)?)/i,
    ]) ?? 0

  const outputTokens =
    extractUsageMetric(combined, [
      /output[_\s-]*tokens?["'\s:=]+([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /completion[_\s-]*tokens?["'\s:=]+([0-9][0-9,]*(?:\.[0-9]+)?)/i,
    ]) ?? 0

  const estimatedCost =
    extractUsageMetric(combined, [
      /estimated[_\s-]*cost["'\s:=]+([$]?[0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /total[_\s-]*cost["'\s:=]+([$]?[0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /cost["'\s:=]+([$]?[0-9][0-9,]*(?:\.[0-9]+)?)/i,
    ]) ?? 0

  const requestCount = Math.max(
    1,
    Math.round(
      extractUsageMetric(combined, [
        /request[_\s-]*count["'\s:=]+([0-9][0-9,]*)/i,
        /requests?["'\s:=]+([0-9][0-9,]*)/i,
      ]) ?? 1,
    ),
  )

  return {
    inputTokens: Math.max(0, Math.round(inputTokens)),
    outputTokens: Math.max(0, Math.round(outputTokens)),
    estimatedCost: Math.max(0, Number(estimatedCost.toFixed(6))),
    requestCount,
  }
}

async function recordUsageEvent(
  missionId: string,
  projectId: string | undefined,
  agent: Agent,
  result: { exitCode: number; stdout: string; stderr: string },
) {
  if (!supabase) return

  const telemetry = parseUsageTelemetry(result.stdout, result.stderr)

  try {
    await supabase.from('usage_events').insert({
      mission_id: missionId,
      project_id: projectId || null,
      agent_id: agent.id,
      provider: agent.provider,
      agent_name: agent.name,
      input_tokens: telemetry.inputTokens,
      output_tokens: telemetry.outputTokens,
      request_count: telemetry.requestCount,
      estimated_cost: telemetry.estimatedCost,
      status: result.exitCode === 0 ? 'success' : 'failed',
    })
  } catch (error) {
    console.error('Failed to record usage event:', error)
  }
}

async function createApproval(
  missionId: string,
  task: Task,
  agentName: string,
  command: string,
  repoPath: string,
) {
  const client = ensureSupabase()
  const { data, error } = await client
    .from('approvals')
    .insert({
      mission_id: missionId,
      title: `Approve execution for ${task.title}`,
      requesting_agent: agentName,
      risk_level: 'high',
      risk_score: 80,
      status: 'pending',
      affected_project: repoPath,
      changed_files: [],
      requested_commands: [command],
      requested_permissions: { terminalExec: true, fileWrite: true },
      rationale: 'This mission step executes a local CLI command that can mutate the target repository.',
      suggested_policy: 'Approve only when the command matches the intended mission scope.',
      limits: { cwd: repoPath },
    })
    .select('id')
    .single()

  if (error || !data) {
    throw error || new Error('Failed to create approval.')
  }

  return data.id
}

async function writeMissionArtifact(projectPath: string, mission: Mission, summary: string) {
  const artifactDir = path.join(projectPath, '.agent-os', 'artifacts')
  await ensureDirectory(artifactDir)

  const artifactPath = path.join(artifactDir, `${mission.id}.md`)
  const markdown = [
    `# ${mission.title}`,
    '',
    `goal:: ${mission.goal}`,
    `completed-at:: ${new Date().toISOString()}`,
    '',
    '## Summary',
    '',
    summary,
    '',
  ].join('\n')

  await fs.writeFile(artifactPath, markdown, 'utf8')
  return artifactPath
}

async function executeTask(
  mission: Mission,
  task: Task,
  projectPath: string,
  agent: Agent,
  config: RuntimeConfig,
) {
  const client = ensureSupabase()
  const agentName = agent.name

  await setTaskStatus(task.id, {
    status: 'running',
    progress: 10,
    current_action: 'Preparing execution context',
    updated_at: new Date().toISOString(),
  })

  await insertLog(mission.id, 'info', agentName, `Starting task: ${task.title}`)
  await insertAgentMessage(mission.id, agent.id, `Working on "${task.title}"`, 'thought')

  if (agent.name.toLowerCase().includes('graphify') || agent.model_or_tool.toLowerCase().includes('graphify')) {
    const graphResult = await syncProjectGraph(mission.project_id || '')
    await setTaskStatus(task.id, {
      status: 'completed',
      progress: 100,
      current_action: `Indexed ${graphResult.nodeCount} graph nodes`,
      updated_at: new Date().toISOString(),
    })
    await insertLog(mission.id, 'info', agentName, `Graph sync completed with ${graphResult.nodeCount} nodes.`)
    return
  }

  if (agent.name.toLowerCase().includes('logseq') || agent.model_or_tool.toLowerCase().includes('logseq')) {
    const exportPath = await exportLogseqPage(mission.project_id || '', config.logseqGraphPath)
    await setTaskStatus(task.id, {
      status: 'completed',
      progress: 100,
      current_action: `Exported Logseq page to ${exportPath}`,
      updated_at: new Date().toISOString(),
    })
    await insertLog(mission.id, 'info', agentName, `Logseq export written to ${exportPath}`)
    return
  }

  if (!config.allowTerminal) {
    throw new Error('Terminal execution is disabled in settings.')
  }

  const command = interpolateCommandTemplate(resolveCommandTemplate(agent), {
    repoPath: projectPath,
    taskTitle: task.title,
    taskDescription: task.description || '',
    taskPrompt: [task.title, task.description || '', `Mission: ${mission.goal}`].filter(Boolean).join('\n'),
    missionGoal: mission.goal,
    missionTitle: mission.title,
    graphifyIndexPath: config.graphifyIndexPath,
    logseqGraphPath: config.logseqGraphPath,
  })

  if (isDangerousCommand(command)) {
    throw new Error(`Blocked dangerous command: ${command}`)
  }

  if (requiresApproval(command, config.allowGitPush) && config.requireApprovals) {
    await setMissionStatus(mission.id, { status: 'needs_approval' })
    await setTaskStatus(task.id, {
      current_action: 'Waiting for approval',
      updated_at: new Date().toISOString(),
    })
    const approvalId = await createApproval(mission.id, task, agent.name, command, projectPath)
    const approved = await waitForApproval(approvalId, mission.id)
    if (!approved) {
      throw new Error('Approval rejected or timed out.')
    }
    await setMissionStatus(mission.id, { status: 'running' })
  }

  await setTaskStatus(task.id, {
    progress: 45,
    current_action: 'Executing local CLI',
    updated_at: new Date().toISOString(),
  })

  const { data: runRow } = await client
    .from('agent_runs')
    .insert({
      agent_id: agent.id,
      task_id: task.id,
      command,
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .select('id')
    .single()

  const startedAt = Date.now()
  const result = await runShellCommand(command, projectPath, getAgentEnvironment(agent, config), mission.id, agentName)
  const durationMs = Date.now() - startedAt

  await client
    .from('agent_runs')
    .update({
      status: result.exitCode === 0 ? 'completed' : 'failed',
      stdout: result.stdout.slice(0, 50000),
      stderr: result.stderr.slice(0, 50000),
      exit_code: result.exitCode,
      duration_ms: durationMs,
      completed_at: new Date().toISOString(),
    })
    .eq('id', runRow?.id || '')

  await recordUsageEvent(mission.id, mission.project_id || undefined, agent, result)

  if (result.exitCode !== 0) {
    throw new Error(result.stderr || result.stdout || `Command failed with exit code ${result.exitCode}`)
  }

  await setTaskStatus(task.id, {
    status: 'completed',
    progress: 100,
    current_action: 'Completed',
    updated_at: new Date().toISOString(),
  })
}

async function runMission(missionId: string, options: { restartFromCheckpoint?: boolean } = {}) {
  const client = ensureSupabase()
  const config = await getRuntimeConfig()

  const { data: mission, error: missionError } = await client
    .from('missions')
    .select('*')
    .eq('id', missionId)
    .single()

  if (missionError || !mission) {
    throw missionError || new Error('Mission not found.')
  }

  const { data: project } = await client
    .from('projects')
    .select('*')
    .eq('id', mission.project_id)
    .single()

  const { data: tasks, error: tasksError } = await client
    .from('tasks')
    .select('*')
    .eq('mission_id', missionId)
    .order('order_index', { ascending: true })

  const { data: agents } = await client.from('agents').select('*')

  if (tasksError || !tasks || tasks.length === 0) {
    throw tasksError || new Error('Mission has no tasks.')
  }

  const missionTasks = tasks as Task[]
  const agentList = (agents || []) as Agent[]
  const projectPath = project?.repo_path || process.cwd()
  const resumeFromCheckpoint = Boolean(options.restartFromCheckpoint)
  const resumeTaskIndex = resumeFromCheckpoint ? getResumeTaskIndex(missionTasks) : 0
  const resumeTask = missionTasks[resumeTaskIndex] || null

  await ensureDirectory(projectPath)

  if (resumeFromCheckpoint && resumeTaskIndex > 0) {
    for (const task of missionTasks.slice(resumeTaskIndex)) {
      await setTaskStatus(task.id, {
        status: 'queued',
        progress: 0,
        updated_at: new Date().toISOString(),
      })
    }

    await setMissionStatus(missionId, {
      status: 'running',
      progress: Math.round((resumeTaskIndex / missionTasks.length) * 100),
      updated_at: new Date().toISOString(),
    })
    await insertLog(
      missionId,
      'info',
      'System',
      resumeTask
        ? `Resuming mission from task ${resumeTaskIndex + 1}: ${resumeTask.title}`
        : 'Resuming mission with all tasks already completed.',
    )
  } else {
    await setMissionStatus(missionId, {
      status: 'running',
      progress: 0,
      updated_at: new Date().toISOString(),
    })
    await insertLog(missionId, 'info', 'System', `Mission started in ${projectPath}`)
  }

  for (let index = resumeTaskIndex; index < missionTasks.length; index++) {
    const task = missionTasks[index]

    const { data: missionState } = await client.from('missions').select('status').eq('id', missionId).single()
    if (missionState?.status === 'draft') {
      await insertLog(missionId, 'warning', 'System', 'Mission stopped by user.')
      return
    }

    const agent =
      agentList.find(candidate => candidate.id === task.agent_id) ||
      agentList.find(candidate => candidate.name.toLowerCase().includes(config.primaryAgentId.replace('_', ' '))) ||
      agentList[0]

    if (!agent) {
      throw new Error(`No agent available for task "${task.title}"`)
    }

    try {
      await executeTask(mission as Mission, task, projectPath, agent, config)
      const progress = Math.round(((index + 1) / missionTasks.length) * 100)
      await setMissionStatus(missionId, {
        status: 'running',
        progress,
        updated_at: new Date().toISOString(),
      })
    } catch (error) {
      await setTaskStatus(task.id, {
        status: 'failed',
        progress: 100,
        current_action: error instanceof Error ? error.message : 'Task failed',
        updated_at: new Date().toISOString(),
      })
      await setMissionStatus(missionId, {
        status: 'failed',
        updated_at: new Date().toISOString(),
      })
      await insertLog(
        missionId,
        'error',
        agent.name,
        error instanceof Error ? error.message : 'Unknown task failure',
      )
      throw error
    }
  }

  const summary =
    resumeFromCheckpoint && resumeTaskIndex > 0
      ? resumeTaskIndex < missionTasks.length
        ? `Resumed from task ${resumeTaskIndex + 1} and completed the remaining ${missionTasks.length - resumeTaskIndex} tasks with local worker execution.`
        : 'Resumed with all tasks already completed and finalized the mission artifacts.'
      : `Completed ${missionTasks.length} tasks with local worker execution and persisted all telemetry in Supabase.`
  const artifactPath = await writeMissionArtifact(projectPath, mission as Mission, summary)

  await client.from('artifacts').insert({
    mission_id: missionId,
    name: `${mission.title} summary`,
    type: 'markdown',
    path: artifactPath,
    content: summary,
  })

  if (mission.project_id) {
    await client.from('memories').insert({
      project_id: mission.project_id,
      mission_id: missionId,
      title: `Mission completed: ${mission.title}`,
      content: summary,
      source: 'Agent OS Worker',
      scope: 'project',
      tags: ['mission', 'delivery'],
      pinned: false,
    })
  }

  await setMissionStatus(missionId, {
    status: 'completed',
    progress: 100,
    final_summary: summary,
    updated_at: new Date().toISOString(),
  })
  await insertLog(missionId, 'info', 'System', 'Mission completed successfully.')
}

async function getProjectIdFallback(projectId?: string) {
  if (projectId) return projectId

  const client = ensureSupabase()
  const { data: project } = await client.from('projects').select('id').limit(1).single()
  if (!project) {
    throw new Error('No project available.')
  }

  return project.id
}

app.get('/health', async (_req, res) => {
  try {
    const config = await getRuntimeConfig()
    res.json({
      status: 'ok',
      worker: 'Agent OS Local Worker',
      timestamp: new Date().toISOString(),
      config: {
        supabaseConfigured: Boolean(config.supabaseUrl && config.serviceRoleKey),
        graphifyIndexPath: config.graphifyIndexPath,
        logseqGraphPath: config.logseqGraphPath,
      },
    })
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Health check failed.' })
  }
})

app.get('/tools/status', async (_req, res) => {
  const config = await getRuntimeConfig()
  const [hermes, codexPlus, openClaw, antigravity, graphify, supabaseCli, graphifyPathExists, logseqPathExists] = await Promise.all([
    checkBinary('hermes'),
    checkBinary('codex-plus').then(result => result || checkBinary('codex')),
    checkBinary('openclaw'),
    checkBinary('agy').then(result => result || checkBinary('antigravity2').then(inner => inner || checkBinary('antigravity'))),
    checkBinary('graphify'),
    checkBinary('supabase'),
    pathExists(config.graphifyIndexPath),
    pathExists(config.logseqGraphPath),
  ])

  const statuses: Record<string, ToolStatus> = {
    worker: { available: true, details: `Listening on http://localhost:${PORT}` },
    supabase: {
      available: Boolean(config.supabaseUrl && config.serviceRoleKey),
      details: config.supabaseUrl || 'Missing APP_SUPABASE_URL / service key',
    },
    graphify: {
      available: Boolean(graphify || graphifyPathExists),
      details: graphify || config.graphifyIndexPath || 'Graphify CLI or index path missing',
    },
    logseq: {
      available: logseqPathExists,
      details: config.logseqGraphPath || 'Missing LOGSEQ_GRAPH_PATH',
    },
    hermes: { available: Boolean(hermes), details: hermes || 'CLI not found in PATH' },
    codex_plus: { available: Boolean(codexPlus), details: codexPlus || 'CLI not found in PATH' },
    openclaw: { available: Boolean(openClaw), details: openClaw || 'CLI not found in PATH' },
    antigravity: { available: Boolean(antigravity), details: antigravity || 'CLI not found in PATH' },
    supabase_cli: { available: Boolean(supabaseCli), details: supabaseCli || 'CLI not found in PATH' },
  }

  res.json({ status: 'ok', tools: statuses })
})

app.post('/tools/test', async (req, res) => {
  const { command } = req.body as { command?: string }
  if (!command) {
    return res.status(400).json({ error: 'Command parameter required.' })
  }

  const pathResult = await checkBinary(command)
  res.json({ available: Boolean(pathResult), path: pathResult || '' })
})

app.post('/command/run', async (req, res) => {
  try {
    const config = await getRuntimeConfig()
    const { command, cwd } = req.body as { command?: string; cwd?: string }

    if (!command) {
      return res.status(400).json({ error: 'Command required.' })
    }

    if (!config.allowTerminal) {
      return res.status(403).json({ error: 'Terminal execution is disabled in settings.' })
    }

    if (isDangerousCommand(command) || (!config.allowGitPush && command.toLowerCase().includes('git push'))) {
      return res.status(400).json({ error: 'Command blocked by safety policy.' })
    }

    const result = await runShellCommand(command, cwd || process.cwd(), {}, 'ad-hoc-command', 'Command')
    res.json({
      success: result.exitCode === 0,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
    })
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Command failed.' })
  }
})

app.post('/system/pick-directory', async (_req, res) => {
  try {
    const selection = await pickDirectoryFromSystem()
    res.json(selection)
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Directory picker failed.',
    })
  }
})

app.post('/graph/sync', async (req, res) => {
  try {
    const projectId = await getProjectIdFallback(req.body?.project_id as string | undefined)
    const graphResult = await syncProjectGraph(projectId)
    res.json({
      success: true,
      message: `Synced ${graphResult.nodeCount} nodes and ${graphResult.edgeCount} edges from ${graphResult.repoPath}.`,
    })
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Graph sync failed.' })
  }
})

app.post('/context-builder/data', async (req, res) => {
  try {
    const client = ensureSupabase()
    const projectId = await getProjectIdFallback(req.body?.project_id as string | undefined)
    const { data: project, error } = await client
      .from('projects')
      .select('id, repo_path')
      .eq('id', projectId)
      .single()

    if (error || !project) {
      throw error || new Error('Project not found.')
    }

    const repoPath = project.repo_path || process.cwd()
    const sourceFiles = await buildRepoFileSummaries(repoPath)

    res.json({
      success: true,
      repoPath,
      sourceFiles,
    })
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Context builder data failed.' })
  }
})

app.post('/logseq/import', async (req, res) => {
  try {
    const config = await getRuntimeConfig()
    const projectId = await getProjectIdFallback(req.body?.project_id as string | undefined)
    const imported = await importLogseqPages(projectId, config.logseqGraphPath)
    res.json({ success: true, message: `Imported ${imported} Logseq pages into memories.` })
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Logseq import failed.' })
  }
})

app.post('/logseq/export', async (req, res) => {
  try {
    const config = await getRuntimeConfig()
    const projectId = await getProjectIdFallback(req.body?.project_id as string | undefined)
    const exportedPath = await exportLogseqPage(projectId, config.logseqGraphPath)
    res.json({ success: true, message: `Exported project memories to ${exportedPath}.` })
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Logseq export failed.' })
  }
})

app.post('/missions/plan', async (req, res) => {
  try {
    const body = (req.body || {}) as PlanRequestBody
    const title = (body.title || '').trim()
    const goal = (body.goal || '').trim()
    const template = (body.template || 'General').trim()

    if (!title || !goal) {
      return res.status(400).json({ error: 'Mission title and goal are required.' })
    }

    const config = await getRuntimeConfig()
    const client = ensureSupabase()
    const projectId = await getProjectIdFallback(body.project_id)

    const [{ data: project }, { data: allAgents, error: agentsError }] = await Promise.all([
      client.from('projects').select('repo_path').eq('id', projectId).single(),
      client.from('agents').select('id, name, role, model_or_tool, command_template').order('name'),
    ])

    if (agentsError || !allAgents || allAgents.length === 0) {
      return res.status(500).json({ error: 'No agents available to synthesize mission plan.' })
    }

    const knownAgents = allAgents.map(agent => ({
      id: agent.id,
      name: agent.name,
      role: agent.role,
    }))
    const availableAgents: PlannerAgentSummary[] = (body.available_agents || []).map(agent => ({
      id: agent.id,
      name: agent.name,
      role: agent.role,
    }))
    const fallbackAvailableAgents =
      availableAgents.length > 0
        ? availableAgents
        : knownAgents
    const selectedAgentIdsInput =
      Array.isArray(body.selected_agent_ids) && body.selected_agent_ids.length > 0
        ? body.selected_agent_ids
        : fallbackAvailableAgents.map(agent => agent.id)
    const planningAgents = fallbackAvailableAgents.filter(agent => selectedAgentIdsInput.includes(agent.id))
    const scopedPlanningAgents = planningAgents.length > 0 ? planningAgents : fallbackAvailableAgents
    const selectedAgentIds = scopedPlanningAgents.map(agent => agent.id)

    const hermesAgent =
      allAgents.find(agent =>
        selectedAgentIds.includes(agent.id) &&
        `${agent.name} ${agent.model_or_tool}`.toLowerCase().includes('hermes'),
      ) ||
      allAgents.find(agent => `${agent.name} ${agent.model_or_tool}`.toLowerCase().includes('hermes'))

    if (!hermesAgent) {
      return res.status(400).json({ error: 'Hermes agent is not configured in the registry.' })
    }

    if (!config.allowTerminal) {
      return res.status(403).json({ error: 'Terminal execution is disabled in settings.' })
    }

    const repoPath = project?.repo_path || process.cwd()
    const planningPrompt = buildHermesPlanningPrompt({
      title,
      goal,
      template,
      availableAgents: scopedPlanningAgents,
      selectedAgentIds,
    })

    const commandTemplate = resolveCommandTemplate(hermesAgent)
    const command = interpolateCommandTemplate(commandTemplate, {
      repoPath,
      taskTitle: `Synthesize mission plan: ${title}`,
      taskDescription: goal,
      taskPrompt: planningPrompt,
      missionGoal: planningPrompt,
      missionTitle: title,
      graphifyIndexPath: config.graphifyIndexPath,
      logseqGraphPath: config.logseqGraphPath,
    })

    if (isDangerousCommand(command)) {
      return res.status(400).json({ error: 'Hermes command template resolved to a blocked command.' })
    }

    const result = await runShellCommand(
      command,
      repoPath,
      getAgentEnvironment(hermesAgent, config),
      'ad-hoc-command',
      'Hermes Planner',
    )

    if (result.exitCode !== 0) {
      return res.status(500).json({
        error: 'Hermes planner command failed.',
        commandTemplate,
        stderr: result.stderr.slice(0, 1200),
      })
    }

    const parsed = extractJsonPayload(`${result.stdout}\n${result.stderr}`)
    const fallbackAgentId =
      selectedAgentIds.find(id => scopedPlanningAgents.some(agent => agent.id === id)) ||
      hermesAgent.id
    const tasks = normalizePlannerTasks(parsed, scopedPlanningAgents, selectedAgentIds, fallbackAgentId)

    if (tasks.length < 2) {
      return res.status(422).json({
        error: 'Hermes returned an unusable or vague plan payload.',
        commandTemplate,
        outputPreview: `${result.stdout}\n${result.stderr}`.trim().slice(0, 1400),
      })
    }

    return res.json({
      success: true,
      source: 'hermes',
      tasks,
    })
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Mission planning failed.' })
  }
})

app.post('/missions/:missionId/run', async (req, res) => {
  const { missionId } = req.params
  const { restartFromCheckpoint = false } = (req.body || {}) as MissionRunRequestBody

  if (runningMissions.has(missionId)) {
    return res.json({ success: true, message: 'Mission already running.' })
  }

  runningMissions.add(missionId)
  void runMission(missionId, { restartFromCheckpoint })
    .catch(error => {
      console.error(`Mission ${missionId} failed:`, error)
    })
    .finally(() => {
      runningMissions.delete(missionId)
    })

  res.json({ success: true, message: `Mission ${missionId} launched.` })
})

app.listen(PORT, () => {
  console.log('=========================================')
  console.log(`Agent OS local worker running on http://localhost:${PORT}`)
  console.log(`Supabase configured: ${Boolean(baseSupabaseUrl && baseServiceRoleKey)}`)
  console.log('=========================================')
})
