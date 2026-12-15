import { appError } from "@mirai/contracts"
import type { AccessMode, Command, Data } from '@mirai/contracts'
import type { Store } from '../storage/database'

/** Modes whose tools the person releases in Settings > Ferramentas. Full access releases everything. */
export const policyModes = ['read-only', 'workspace-write'] as const
export type PolicyMode = typeof policyModes[number]
export type ToolPolicy = Record<PolicyMode, string[]>

export const globalSessionTools = ['ListAgents', 'SendMessage', 'list_agents', 'send_message', 'listagents', 'sendmessage']

export function isGlobalSessionTool(tool: unknown) {
  if (typeof tool !== 'string') return false
  const name = tool.trim().toLowerCase().replace(/[\s_-]/g, '')
  return name === 'listagents' || name === 'sendmessage'
}

/**
 * Claude Code's native tools, as the `system/init` message of CLI 2.1.345 lists them with the `claude_code` preset,
 * plus Glob, Grep, MultiEdit, WebFetch and TodoWrite that other builds offer. AskUserQuestion and ExitPlanMode
 * are left out: they always become a card; so is ToolSearch, always allowed. Task is listed as Agent, the name its calls carry.
 */
export const nativeToolNames = ['Read', 'Glob', 'Grep', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Bash', 'Monitor', 'WebFetch', 'WebSearch',
  'Agent', 'TodoWrite', 'Skill', 'EnterPlanMode', 'EnterWorktree', 'ExitWorktree', 'CronCreate', 'CronDelete', 'CronList',
  'ScheduleWakeup', 'RemoteTrigger', 'PushNotification', 'TaskStop', 'Workflow', 'ReportFindings', 'McpTaskCheck',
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
    if (!isGlobalSessionTool(row.tool)) policy[row.mode as PolicyMode]?.push(String(row.tool))
  return policy
}

/** `tools.policy`: the released tools per mode and the tools there are to release. */
export function readPolicy(store: Store): Data { return { policy: toolPolicy(store), tools: nativeToolNames } }

/** `tools.setPolicy {mode, tool, allowed}`: applies from the next call on, in every session of that mode. */
export function setToolPolicy(store: Store, request: Command): Data {
  const { mode, tool, allowed } = request.payload
  if (!policyModes.some(m => m === mode)) throw appError('invalidAccessMode')
  if (typeof tool !== 'string' || !nativeToolNames.includes(tool)) throw appError('unknownTool')
  if (typeof allowed !== 'boolean') throw appError('invalidChoice')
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
 * What "Permitir nesta sessão" released: a rule Claude suggested (`rule`, its ruleContent), the whole tool when the
 * suggestion had no content, or the exact call (`input`) when there was no suggestion or its content cannot be read here.
 */
export interface Grant { tool: string; rule?: string; input?: string }

const toolOf = (tool: string) => tool === 'Task' ? 'Agent' : tool
/** The input as one string, keys sorted, so the same call matches whatever order its keys come in. */
function exact(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(exact).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${exact((value as Record<string, unknown>)[k])}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}
/** The call a grant without a rule repeats: for Bash its command, for other tools the whole input. */
const call = (tool: string, input: Record<string, unknown>) =>
  exact(tool === 'Bash' ? { command: typeof input.command === 'string' ? input.command.trim() : input.command } : input)
/** Bash rules are matched against a single command: chaining, pipes, substitution or redirection always ask. */
const compound = /&|\||;|`|\$\(|<|>|\n/
/** A Bash rule's prefix: `npm test:*` or `npm test *`. Other wildcards are not read here. */
const prefixOf = (rule: string) => /^[^*]+(?::\*| \*)$/.test(rule) ? rule.slice(0, -2).trimEnd() : undefined
const readable = (tool: string, rule: string) => (tool === 'Bash' && (!rule.includes('*') || prefixOf(rule) !== undefined))
  || (tool === 'WebFetch' && rule.startsWith('domain:'))
function host(url: unknown) {
  try { return typeof url === 'string' ? new URL(url).hostname : undefined } catch { return undefined }
}

/** The grants of an "allowSession" answer: Claude's suggested `addRules`, or the call itself without one. */
export function grantsOf(tool: string, input: Record<string, unknown>, suggestions: unknown[]): Grant[] {
  const rules = suggestions.flatMap(s => {
    const u = s as { type?: string; behavior?: string; rules?: { toolName: string; ruleContent?: string }[] }
    return u.type === 'addRules' && u.behavior === 'allow' && Array.isArray(u.rules) ? u.rules : []
  })
  const grants = rules.flatMap(({ toolName, ruleContent }): Grant[] => {
    const name = toolOf(toolName)
    if (!ruleContent) return [{ tool: name }]
    if (readable(name, ruleContent)) return [{ tool: name, rule: ruleContent }]
    return name === toolOf(tool) ? [{ tool: name, input: call(name, input) }] : []
  })
  return grants.length ? grants : [{ tool: toolOf(tool), input: call(toolOf(tool), input) }]
}

/** Whether "Permitir nesta sessão" covers this call. */
export function isGranted(granted: readonly Grant[], tool: string, input: Record<string, unknown>) {
  const name = toolOf(tool)
  return granted.some(g => {
    if (g.tool !== name) return false
    if (g.input !== undefined) return g.input === call(name, input)
    if (g.rule === undefined) return true
    if (name === 'WebFetch') return host(input.url) === g.rule.slice('domain:'.length)
    if (typeof input.command !== 'string') return false
    const command = input.command.trim()
    if (compound.test(command)) return false
    const prefix = prefixOf(g.rule)
    return prefix === undefined ? command === g.rule : command === prefix || command.startsWith(prefix + ' ')
  })
}

/** Whether "Permitir nesta sessão" can apply to this tool: a mediated session cards its edits and commands every time. */
export function sessionGrantable(tool: string, mediated: boolean) {
  return !isGlobalSessionTool(tool) && !['AskUserQuestion', 'ExitPlanMode'].includes(tool) && !(mediated && mediatedTools.includes(toolOf(tool)))
}

/** Whether a call runs without a card. */
export function decidePermission({ tool, input, mode, policy, mediated, granted, own }: {
  tool: string; input: Record<string, unknown>; mode: AccessMode; policy: ToolPolicy; mediated: boolean; granted: readonly Grant[]
  /** The full names (`mcp__mirai__mirai_file`) of the tools Mirai registered on its own MCP server for this session. */
  own: ReadonlySet<string>
}): 'allow' | 'ask' | 'deny' {
  if (isGlobalSessionTool(tool)) return 'deny'
  const name = toolOf(tool)
  if (name === 'AskUserQuestion' || name === 'ExitPlanMode') return 'ask'
  // Mirai's own tools decide their access themselves; only their exact names pass, since a person's MCP server may share the prefix.
  // ToolSearch only loads the schema of a deferred tool (Mirai's own among them, beside the person's MCP servers); the call that follows is decided on its own.
  if (own.has(tool) || name === 'ToolSearch') return 'allow'
  // A mediated session edits and runs commands through Mirai, whatever its mode.
  if (mediated && mediatedTools.includes(name)) return mode==='read-only' ? 'deny' : 'ask'
  if (mode === 'full-access') return 'allow'
  return policy[mode].includes(name) || isGranted(granted, name, input) ? 'allow' : 'ask'
}
