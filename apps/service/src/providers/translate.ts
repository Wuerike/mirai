import type { ClaudeFrame,ClaudeResult } from './claudeProtocol'
import { isRecord } from '@mirai/contracts'
import type { ClaudeHistoryMessage } from './claudeHistory'
import { planRelease, type Release } from './streaming'

export type ToolState = 'running' | 'completed' | 'failed' | 'interrupted' | 'unfinished'
type TextItem = { itemId: string; kind: 'text'; text: string; streaming: boolean; parentId?: string; at: number }
type ThinkingItem = { itemId: string; kind: 'thinking'; text: string; startedAt: number; endedAt?: number; parentId?: string; at: number }
type ToolItem = { itemId: string; kind: 'tool'; name: string; input: unknown; state: ToolState; output?: string; outputBytes?: number
  truncated?: boolean; exitCode?: number; patch?: unknown; before?: string; parentId?: string; at: number }
export type ChatItem = TextItem | ThinkingItem | ToolItem | { itemId: string; kind: 'orphan'; output: string; parentId?: string; at: number }
export type TurnStatus = 'completed' | 'failed' | 'interrupted'
/** A subagent Claude launched, whole state; `at` is its latest activity. */
export type ChatTask = { taskId: string; toolUseId?: string; description: string; subagentType?: string; background: boolean
  state: 'running' | 'completed' | 'failed' | 'stopped' | 'unfinished'; startedAt: number; endedAt?: number; summary?: string; at: number }
export type Usage = { inputTokens: number; outputTokens: number; contextTokens?: number }
export type TimelineEvent =
  | { kind: 'item'; item: ChatItem; output?: string }
  | { kind: 'task'; task: ChatTask }
  | { kind: 'prompt'; uuid: string; text: string }
  | { kind: 'completed'; status: TurnStatus; at: number; durationMs: number; usage?: Usage; contextWindow?: number
      resetsAt?: number; lastAssistantUuid?: string; text?: string }

/** Characters of tool output carried in the event; the rest is stored apart. */
export const outputHead = 4000

// T3 terminalStatusFromResult.
function terminalStatus(m: ClaudeResult): TurnStatus {
  if (m.terminal_reason === 'aborted_tools' || m.terminal_reason === 'aborted_streaming') return 'interrupted'
  if (m.subtype === 'success') return m.is_error ? 'failed' : 'completed'
  const errors = (m.errors??[]).join('\n').toLowerCase()
  return errors.includes('interrupt') || errors.includes('cancel') ? 'interrupted' : 'failed'
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  return Array.isArray(content) ? content.filter(b => isRecord(b) && b.type === 'text').map(b => String(b.text)).join('\n') : ''
}

interface Open { item: TextItem | ThinkingItem; full: string; release?: Release }

export function createTranslator(_cwd: string) {
  const seen = new Set<string>(), finished = new Set<string>(), open = new Map<string, Open>(), tools = new Map<string, ToolItem>()
  const tasks = new Map<string, ChatTask>()
  const streaming = new Map<string, string>(), blocks = new Map<string, number>(), indexes = new Map<string, string>()
  let resetsAt: number | undefined, lastAssistant: string | undefined, model: string | undefined, context: number | undefined
  const parentOf = (parent?: string | null) => parent ? { parentId: parent } : {}

  const show = (o: Open, text: string): TimelineEvent => {
    o.item = { ...o.item, text }
    return { kind: 'item', item: o.item }
  }
  const grow = (itemId: string | undefined, delta: string, now: number): TimelineEvent[] => {
    const o = itemId ? open.get(itemId) : undefined
    if (!o) return []
    o.full += delta
    return release(o, now)
  }
  const release = (o: Open, now: number): TimelineEvent[] => {
    const plan = planRelease(o.release, o.full, now)
    o.release = plan.state
    return plan.release === undefined ? [] : [show(o, plan.release)]
  }
  const finish = (itemId: string, text?: string, start?: Open['item']): TimelineEvent[] => {
    if (finished.has(itemId)) return []
    const o = open.get(itemId) ?? (start ? { item: start, full: '' } : undefined)
    if (!o) return []
    finished.add(itemId)
    open.delete(itemId)
    o.item = o.item.kind === 'text' ? { ...o.item, streaming: false } : { ...o.item, endedAt: Date.now() }
    return [show(o, text || o.full)]
  }

  function stream(event: Extract<ClaudeFrame, { type: 'stream_event' }>['event'], parent: string | null | undefined): TimelineEvent[] {
    const key = parent ?? '', now = Date.now()
    if (event.type === 'message_start') {
      streaming.set(key, event.message.id)
      if (!parent) {
        const u = event.message.usage
        model = event.message.model
        context = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
      }
      return []
    }
    if (event.type === 'message_delta' && !parent && context !== undefined) context += event.usage.output_tokens
    const messageId = streaming.get(key)
    if (!messageId || !('index' in event)) return []
    const slot = `${messageId}:${event.index}`
    if (event.type === 'content_block_start') {
      const block = event.content_block
      if (block.type !== 'text' && block.type !== 'thinking') return []
      const itemId = `${messageId}:${block.type}:${event.index}`
      indexes.set(slot, itemId)
      const item: Open['item'] = block.type === 'text'
        ? { itemId, kind: 'text', text: '', streaming: true, ...parentOf(parent), at: now }
        : { itemId, kind: 'thinking', text: '', startedAt: now, ...parentOf(parent), at: now }
      const o: Open = { item, full: '' }
      open.set(itemId, o)
      return item.kind === 'thinking' ? [show(o, '')] : []
    }
    if (event.type === 'content_block_delta') {
      if (event.delta.type === 'text_delta') return grow(indexes.get(slot), event.delta.text, now)
      if (event.delta.type === 'thinking_delta') return grow(indexes.get(slot), event.delta.thinking, now)
      return []
    }
    if (event.type === 'content_block_stop') {
      const itemId = indexes.get(slot)
      indexes.delete(slot)
      return itemId ? finish(itemId) : []
    }
    return []
  }

  function assistant(m: Extract<ClaudeFrame, { type: 'assistant' }>): TimelineEvent[] {
    const parent = m.parent_tool_use_id, now = Date.now(), out: TimelineEvent[] = []
    if (!parent) lastAssistant = m.uuid
    // Each snapshot carries the blocks of one message in order, so the count gives the stream index.
    const first = blocks.get(m.message.id) ?? 0
    blocks.set(m.message.id, first + m.message.content.length)
    m.message.content.forEach((block, i) => {
      const index = first + i
      if (block.type === 'text') out.push(...finish(`${m.message.id}:text:${index}`, block.text,
        { itemId: `${m.message.id}:text:${index}`, kind: 'text', text: '', streaming: false, ...parentOf(parent), at: now }))
      if (block.type === 'thinking') out.push(...finish(`${m.message.id}:thinking:${index}`, block.thinking,
        { itemId: `${m.message.id}:thinking:${index}`, kind: 'thinking', text: '', startedAt: now, ...parentOf(parent), at: now }))
      if (block.type === 'tool_use' && !tools.has(block.id)) {
        const item: ToolItem = { itemId: block.id, kind: 'tool', name: block.name, input: block.input, state: 'running', ...parentOf(parent), at: now }
        tools.set(block.id, item)
        out.push({ kind: 'item', item })
      }
    })
    return out
  }

  function user(m: Extract<ClaudeFrame, { type: 'user' }>): TimelineEvent[] {
    const content = m.message.content
    const results = Array.isArray(content) ? content.flatMap(b => b.type === 'tool_result' ? [b] : []) : []
    if (!results.length) {
      const text = resultText(content)
      return !m.parent_tool_use_id && m.uuid && text ? [{ kind: 'prompt', uuid: m.uuid, text }] : []
    }
    // Structured output belongs to the message's only result.
    const extra = results.length === 1 && isRecord(m.tool_use_result) ? m.tool_use_result : undefined
    return results.map(block => {
      const full = resultText(block.content), tool = tools.get(block.tool_use_id)
      if (!tool) return { kind: 'item', item: { itemId: `orphan:${block.tool_use_id}`, kind: 'orphan', output: full.slice(0, outputHead),
        ...parentOf(m.parent_tool_use_id), at: Date.now() } }
      const failed = block.is_error === true
      const exit = tool.name === 'Bash' ? (failed ? Number(/^(?:Error: )?Exit code (\d+)/.exec(full)?.[1]) : 0) : Number.NaN
      // The CLI answers a call cut by an interrupt with this rejection.
      const interrupted = extra?.interrupted === true || (failed && full.startsWith("The user doesn't want to proceed with this tool use"))
      const item: ToolItem = { ...tool, state: interrupted ? 'interrupted' : failed ? 'failed' : 'completed',
        output: full.slice(0, outputHead), outputBytes: Buffer.byteLength(full), truncated: full.length > outputHead,
        ...(Number.isFinite(exit) ? { exitCode: exit } : {}), ...(extra?.structuredPatch !== undefined ? { patch: extra.structuredPatch } : {}) }
      tools.set(tool.itemId, item)
      return { kind: 'item', item, ...(item.truncated ? { output: full } : {}) }
    })
  }

  /** Whether an item belongs to a subagent still running in the background, nested or not. */
  const detached = (parent?: string) => {
    for (let id = parent; id; id = tools.get(id)?.parentId)
      if ([...tasks.values()].some(t => t.toolUseId === id && t.background && t.state === 'running')) return true
    return false
  }

  /** Closes open blocks and running tools of the turn; a background subagent's go on. */
  function end(toolState: ToolState): TimelineEvent[] {
    const out = [...open.entries()].filter(([, o]) => !detached(o.item.parentId)).flatMap(([itemId]) => finish(itemId))
    for (const tool of tools.values()) if (tool.state === 'running' && !detached(tool.parentId)) {
      const item = { ...tool, state: toolState }
      tools.set(tool.itemId, item)
      out.push({ kind: 'item', item })
    }
    return out
  }

  /** Subagents only: background shells, monitors, workflows and housekeeping tasks are left out. */
  function task(m: Extract<ClaudeFrame, { type: 'system' }>): TimelineEvent[] {
    const now = Date.now()
    const put = (t: ChatTask): TimelineEvent[] => { tasks.set(t.taskId, t); return [{ kind: 'task', task: t }] }
    if (m.subtype === 'task_started') {
      if (!m.task_id || m.ambient || m.skip_transcript || (m.task_type && m.task_type !== 'local_agent')) return []
      return put({ taskId: m.task_id, ...(m.tool_use_id ? { toolUseId: m.tool_use_id } : {}), description: m.description??'',
        ...(m.subagent_type ? { subagentType: m.subagent_type } : {}), background: m.is_backgrounded === true, state: 'running', startedAt: now, at: now })
    }
    const known = 'task_id' in m && typeof m.task_id === 'string' ? tasks.get(m.task_id) : undefined
    if (!known) return []
    if (m.subtype === 'task_progress') return put({ ...known, at: now })
    if (m.subtype === 'task_updated' && m.patch) {
      const { status, description, end_time, is_backgrounded } = m.patch
      const state = status === 'completed' || status === 'failed' || status === 'running' ? status : status === 'killed' ? 'stopped' : known.state
      return put({ ...known, state, ...(description ? { description } : {}), ...(is_backgrounded !== undefined ? { background: is_backgrounded } : {}),
        ...(end_time ? { endedAt: end_time } : {}), at: now })
    }
    if (m.subtype === 'task_notification' && m.status)
      return put({ ...known, state: m.status, endedAt: known.endedAt ?? now, ...(m.summary ? { summary: m.summary } : {}), at: now })
    return []
  }

  function result(m: ClaudeResult): TimelineEvent[] {
    const status = terminalStatus(m)
    const out = status === 'completed' ? end('unfinished') : end('interrupted')
    const window = model ? m.modelUsage?.[model]?.contextWindow : undefined
    const text = status !== 'failed' ? undefined : m.subtype === 'success' ? m.result : m.errors?.join('\n') || m.subtype
    out.push({ kind: 'completed', status, at: Date.now(), durationMs: m.duration_ms,
      usage: { inputTokens: m.usage.input_tokens + (m.usage.cache_read_input_tokens??0) + (m.usage.cache_creation_input_tokens??0),
        outputTokens: m.usage.output_tokens, ...(context !== undefined ? { contextTokens: context } : {}) },
      ...(window ? { contextWindow: window } : {}), ...(resetsAt && status === 'failed' ? { resetsAt } : {}),
      ...(lastAssistant ? { lastAssistantUuid: lastAssistant } : {}), ...(text ? { text } : {}) })
    resetsAt = lastAssistant = undefined
    return out
  }

  return {
    message(m: ClaudeFrame): TimelineEvent[] {
      if ('uuid' in m && m.uuid) {
        if (seen.has(m.uuid)) return []
        seen.add(m.uuid)
      }
      if (m.type === 'stream_event') return stream(m.event, m.parent_tool_use_id)
      if (m.type === 'assistant') return assistant(m)
      if (m.type === 'user') return user(m)
      if (m.type === 'result') return result(m)
      if (m.type === 'system') return task(m)
      if (m.type === 'rate_limit_event' && m.rate_limit_info.status === 'rejected' && m.rate_limit_info.resetsAt)
        resetsAt = m.rate_limit_info.resetsAt * 1000
      return []
    },
    /** Releases held text whose 400 ms or 800 ms window has passed. */
    flush(now: number): TimelineEvent[] { return [...open.values()].flatMap(o => release(o, now)) },
    end,
  }
}

/** The live mapping over a saved transcript; each prompt opens a turn closed by the next one. */
export function historyEvents(messages: ClaudeHistoryMessage[], cwd: string): TimelineEvent[] {
  const translator = createTranslator(cwd), out: TimelineEvent[] = []
  let last: string | undefined, turn = false
  const close = () => {
    if (!turn) return
    out.push(...translator.end('unfinished'), { kind: 'completed', status: 'completed', at: Date.now(), durationMs: 0,
      ...(last ? { lastAssistantUuid: last } : {}) })
    last = undefined
  }
  for (const m of messages) {
    if (m.type === 'assistant' && !m.parent_tool_use_id) last = m.uuid
    const events = translator.message({ ...m, message: m.message } as unknown as ClaudeFrame)
    if (events.some(e => e.kind === 'prompt')) { close(); turn = true }
    out.push(...events)
  }
  close()
  return out
}
