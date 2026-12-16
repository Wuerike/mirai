import type { AccessMode } from '@mirai/contracts'

export const globalSessionTools = ['ListAgents', 'SendMessage', 'list_agents', 'send_message', 'listagents', 'sendmessage']

export function isGlobalSessionTool(tool: unknown) {
  if (typeof tool !== 'string') return false
  const name = tool.trim().toLowerCase().replace(/[\s_-]/g, '')
  return name === 'listagents' || name === 'sendmessage'
}

const readTools = ['Read','Glob','Grep']
const mediatedTools = ['Edit','MultiEdit','Write','NotebookEdit','Bash']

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
export function decidePermission({ tool, input, mode, mediated, granted, own }: {
  tool: string; input: Record<string, unknown>; mode: AccessMode; mediated: boolean; granted: readonly Grant[]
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
  if (mediated && mediatedTools.includes(name)) return 'deny'
  if (mode === 'full-access') return 'allow'
  return readTools.includes(name) || isGranted(granted, name, input) ? 'allow' : 'ask'
}
