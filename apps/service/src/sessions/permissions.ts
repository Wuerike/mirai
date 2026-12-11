import type { AccessMode, Command, Data } from '@mirai/contracts'
import type { Store } from '../storage/database'

/** Modes whose tools the person releases in Settings > Ferramentas. Full access releases everything. */
export const policyModes = ['read-only', 'workspace-write'] as const
export type PolicyMode = typeof policyModes[number]
export type ToolPolicy = Record<PolicyMode, string[]>

/**
 * Claude Code's native tools, as the `system/init` message of CLI 2.1.345 lists them with the `claude_code` preset,
 * plus Glob, Grep, MultiEdit, WebFetch and TodoWrite that other builds offer. AskUserQuestion and ExitPlanMode
 * are left out: they always become a card. Task is listed as Agent, the name its calls carry.
 */
export const nativeToolNames = ['Read', 'Glob', 'Grep', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Bash', 'Monitor', 'WebFetch', 'WebSearch',
  'Agent', 'TodoWrite', 'Skill', 'ToolSearch', 'EnterPlanMode', 'EnterWorktree', 'ExitWorktree', 'CronCreate', 'CronDelete', 'CronList',
  'ScheduleWakeup', 'RemoteTrigger', 'PushNotification', 'SendMessage', 'ListAgents', 'TaskStop', 'Workflow', 'ReportFindings', 'McpTaskCheck',
  'DesignSync', 'PublishPlugin', 'ShareOnboardingGuide']
const defaults = ['Read', 'Glob', 'Grep']
/** What a mediated delegated session never runs without a card. */
const mediatedTools = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Bash']

/** The table starts with Read, Glob and Grep released in both modes, so turning all of them off stays off. */
function table(store: Store) {
  if (store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='tool_policy'").get()) return
  store.transaction(() => {
    store.sql.exec('CREATE TABLE tool_policy (mode TEXT NOT NULL, tool TEXT NOT NULL, PRIMARY KEY(mode,tool))')
    for (const mode of policyModes) for (const tool of defaults) store.sql.prepare('INSERT INTO tool_policy VALUES(?,?)').run(mode, tool)
  })
}

export function toolPolicy(store: Store): ToolPolicy {
  table(store)
  const policy: ToolPolicy = { 'read-only': [], 'workspace-write': [] }
  for (const row of store.sql.prepare('SELECT mode,tool FROM tool_policy ORDER BY rowid').all())
    policy[row.mode as PolicyMode]?.push(String(row.tool))
  return policy
}

/** `tools.policy`: the released tools per mode and the tools there are to release. */
export function readPolicy(store: Store): Data { return { policy: toolPolicy(store), tools: nativeToolNames } }

/** `tools.setPolicy {mode, tool, allowed}`: applies from the next call on, in every session of that mode. */
export function setToolPolicy(store: Store, request: Command): Data {
  const { mode, tool, allowed } = request.payload
  if (!policyModes.some(m => m === mode)) throw Error('Modo de acesso inválido')
  if (typeof tool !== 'string' || !nativeToolNames.includes(tool)) throw Error('Ferramenta desconhecida')
  if (typeof allowed !== 'boolean') throw Error('Escolha inválida')
  table(store)
  return store.once(request, () => {
    if (allowed) store.sql.prepare('INSERT OR IGNORE INTO tool_policy VALUES(?,?)').run(String(mode), tool)
    else store.sql.prepare('DELETE FROM tool_policy WHERE mode=? AND tool=?').run(String(mode), tool)
    const policy = toolPolicy(store)
    store.append(request, 'tools.policy', { policy })
    return { policy, tools: nativeToolNames }
  })
}

/**
 * Whether "Permitir nesta sessão" covers this call: a granted tool name, or for Bash a rule `Bash(<command>)`,
 * a prefix when it ends in `:*`.
 */
export function isGranted(granted: ReadonlySet<string>, tool: string, input: Record<string, unknown>) {
  if (granted.has(tool)) return true
  if (tool !== 'Bash' || typeof input.command !== 'string') return false
  const command = input.command.trim()
  for (const rule of granted) {
    const content = rule.startsWith('Bash(') && rule.endsWith(')') ? rule.slice(5, -1) : undefined
    if (content === undefined) continue
    if (content.endsWith(':*') ? command === content.slice(0, -2) || command.startsWith(content.slice(0, -2) + ' ') : command === content) return true
  }
  return false
}

/** Whether a call runs without a card. */
export function decidePermission({ tool, input, mode, policy, mediated, granted }: {
  tool: string; input: Record<string, unknown>; mode: AccessMode; policy: ToolPolicy; mediated: boolean; granted: ReadonlySet<string>
}): 'allow' | 'ask' {
  const name = tool === 'Task' ? 'Agent' : tool
  if (name === 'AskUserQuestion' || name === 'ExitPlanMode') return 'ask'
  if (name.startsWith('mcp__mirai__')) return 'allow'
  // A mediated session in full access edits through Mirai: it follows the "Editar na atividade" policy.
  if (mode === 'full-access' && !mediated) return 'allow'
  if (mediated && mediatedTools.includes(name)) return 'ask'
  const released = policy[mode === 'full-access' ? 'workspace-write' : mode]
  return released.includes(name) || isGranted(granted, name, input) ? 'allow' : 'ask'
}
