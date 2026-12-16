import {isProviderName,type ProviderName} from '@mirai/contracts'
import type { Data, Event } from '@mirai/contracts'
import { runSentence, type ToolItem } from './labels'

export type ToolCalls = 'collapsed' | 'expanded' | 'hidden'
export type TextItem = { provider?:ProviderName; itemId: string; kind: 'text'; text: string; streaming: boolean; parentId?: string; at: number }
export type ThinkingItem = { itemId: string; kind: 'thinking'; text: string; startedAt: number; endedAt?: number; parentId?: string; at: number }
export type OrphanItem = { itemId: string; kind: 'orphan'; output: string; parentId?: string; at: number }
export type ChatItem = TextItem | ThinkingItem | ToolItem | OrphanItem
export type TurnStatus = 'completed' | 'failed' | 'interrupted'

/** A subagent's own timeline under its Task row, and its calls for the row's label. */
export interface Subagent { rows: Row[]; tools: ToolItem[]; open: boolean }
export interface HandoffReceipt {
  state:'sending'|'delivered'|'uncertain'|'unknown'
  source?:ProviderName
  configured?:boolean
  destination?:ProviderName
}
export type Row =
  | { kind: 'user'; key: string; event: Event; turnId?: string; handoff?:HandoffReceipt }
  | { kind: 'text'; key: string; item: TextItem }
  | { kind: 'thinking'; key: string; item: ThinkingItem; live: boolean }
  | { kind: 'tool'; key: string; item: ToolItem; subagent?: Subagent }
  | { kind: 'orphan'; key: string; item: OrphanItem }
  | { kind: 'receipt'; key: string; event: Event }
  | { kind: 'group'; key: string; rows: Row[]; sentence: string; live: boolean; open: boolean }
  | { kind: 'fold'; key: string; turnId: string; durationMs: number; sentence: string; status: TurnStatus; open: boolean }
  | { kind: 'turnEnd'; key: string; turnId: string; status: Exclude<TurnStatus, 'completed'>; text?: string; resetsAt?: number }
  | { kind: 'working'; key: string; turnId: string; startedAt: number }

interface Entry { key: string; turn?: string; event?: Event; itemId?: string; requestId?: string; opens?: string }
interface Turn { startedAt: number; anchor: number; completed?: Data }
interface Unit { row: Row; turn?: string }

const isTask = (item: ToolItem) => item.name === 'Task' || item.name === 'Agent'
/** Calls whose card is the whole story: the question or plan card stands in for their tool row. */
const cardTools = ['AskUserQuestion', 'ExitPlanMode']

/**
 * Events of one conversation → rows to draw, in log order. `expanded` holds the keys of groups and
 * turn folds the person toggled; each flips its default (closed, or open when `toolCalls` is 'expanded').
 */
// SPEC_DEVIATION: design lists a `now` option; nothing in the projection depends on the clock (the working timer ticks in its row).
export function projectTimeline(events: Event[], { toolCalls, expanded }: { toolCalls: ToolCalls; expanded: ReadonlySet<string> }): Row[] {
  const items = new Map<string, ChatItem>(), requests = new Map<string, Event>(), turns = new Map<string, Turn>()
  const handoffs = new Map<string,HandoffReceipt>()
  const deliveries = new Map<string,Data>()
  const messages = new Set<number>(), operations = new Set<string>()
  let entries: Entry[] = [], anchor: number | undefined, open: string | undefined
  for (const event of events) {
    const turnId = event.target.turnId, p = event.payload
    if (typeof p.id === 'string' && ['handoff.pending','handoff.delivered','handoff.uncertain'].includes(event.kind)) {
      const prior = handoffs.get(p.id)
      handoffs.set(p.id, {
        state: event.kind==='handoff.delivered' ? 'delivered' : event.kind==='handoff.uncertain' ? 'uncertain' : 'sending',
        configured: typeof p.model==='string'||prior?.configured,
        source: isProviderName(p.source) ? p.source : prior?.source,
        destination: isProviderName(p.destination) ? p.destination : prior?.destination,
      })
    }
    if (event.kind === 'chat.messageDelivery') deliveries.set(event.operationId,p)
    if (event.kind === 'chat.message' && (p.role === 'user' || p.role === 'result' || p.role === 'session')) {
      // A steer enters the running turn, a message written after its turn started (a delivered result) carries it; any other opens the next one.
      const steer = p.steer === true ? open : turnId && turns.has(turnId) ? turnId : undefined
      if (!steer && anchor === undefined) anchor = entries.length
      if (messages.has(event.sequence)) continue
      messages.add(event.sequence)
      // Imported conversations can include several distinct messages from the same import operation.
      const key = operations.has(event.operationId) ? `message:${event.operationId}:${event.sequence}` : `message:${event.operationId}`
      operations.add(event.operationId)
      entries.push({ key, turn: steer, event })
    }
    if (event.kind === 'chat.item' && typeof p.itemId === 'string') {
      if (!items.has(p.itemId)) entries.push({ key: `item:${p.itemId}`, turn: turnId, itemId: p.itemId })
      items.set(p.itemId, p as unknown as ChatItem)
    }
    if (event.kind === 'chat.request' && p.requestId !== undefined) {
      const id = String(p.requestId)
      if (!requests.has(id)) entries.push({ key: `request:${id}`, turn: turnId, requestId: id })
      requests.set(id, event)
    }
    if (event.kind === 'turn.started' && turnId) {
      const opener = anchor === undefined ? undefined : entries[anchor]
      if (opener?.event) opener.opens = turnId
      turns.set(turnId, { startedAt: Number(p.at), anchor: anchor ?? entries.length })
      anchor = undefined
      open = turnId
    }
    if (event.kind === 'turn.completed' && turnId) {
      const turn = turns.get(turnId)
      if (turn) turn.completed = p
      if (open === turnId) open = undefined
      if (p.status !== 'completed') entries.push({ key: `end:${turnId}`, turn: turnId })
    }
    if (event.kind === 'chat.rewound') {
      // The rewound turn and every later one leave the conversation, with the messages that opened them.
      const from = turns.get(String(p.fromTurnId))
      if (from) {
        entries = entries.slice(0, from.anchor)
        for (const [id, turn] of turns) if (turn.anchor >= from.anchor) turns.delete(id)
        if (open && !turns.has(open)) open = undefined
        anchor = undefined
      }
    }
  }

  const children = new Map<string, ChatItem[]>(), top: Entry[] = []
  for (const entry of entries) {
    const item = entry.itemId ? items.get(entry.itemId) : undefined
    const parent = item && 'parentId' in item ? item.parentId : undefined
    if (!parent) { top.push(entry); continue }
    children.set(parent, [...children.get(parent) ?? [], item!])
  }

  const opened = (key: string) => (toolCalls === 'expanded') !== expanded.has(key)
  const itemRow = (item: ChatItem, live: boolean): Row => {
    const key = `item:${item.itemId}`
    if (item.kind === 'text') return { kind: 'text', key, item }
    if (item.kind === 'thinking') return { kind: 'thinking', key, item, live: live && item.endedAt === undefined }
    if (item.kind === 'orphan') return { kind: 'orphan', key, item }
    const kids = children.get(item.itemId)
    if (!kids) return { kind: 'tool', key, item }
    const scope = item.state === 'running'
    return { kind: 'tool', key, item, subagent: { rows: runs(kids.map(kid => ({ row: itemRow(kid, scope) })), () => scope),
      tools: kids.filter((kid): kid is ToolItem => kid.kind === 'tool'), open: opened(key) } }
  }
  /** Two or more calls and finished thoughts in a row, with at least one call, never across a turn. */
  function runs(units: Unit[], live: (turn?: string) => boolean): Row[] {
    const out: Row[] = []
    let span: Unit[] = []
    const close = () => {
      const tools = span.flatMap(u => u.row.kind === 'tool' ? [u.row.item] : [])
      if (span.length > 1 && tools.length) {
        const key = `group:${span[0].row.key}`
        out.push({ kind: 'group', key, rows: span.map(u => u.row), open: opened(key), live: live(span[0].turn),
          sentence: runSentence(tools, tools.some(t => t.state === 'running')) })
      } else out.push(...span.map(u => u.row))
      span = []
    }
    for (const unit of units) {
      const { row } = unit
      const member = (row.kind === 'tool' && !isTask(row.item)) || (row.kind === 'thinking' && !row.live)
      if (span.length && (!member || unit.turn !== span[0].turn)) close()
      if (member) span.push(unit)
      else out.push(row)
    }
    close()
    return out
  }

  const isLive = (turn?: string) => turn !== undefined && turn === open
  const units: Unit[] = top.flatMap((entry): Unit[] => {
    const { turn } = entry
    if (entry.event) {
      const id=entry.event.payload.handoffId
      const handoff=typeof id==='string' ? handoffs.get(id) ?? {state:'unknown' as const} : undefined
      const delivery = deliveries.get(entry.event.operationId)
      const event = delivery?.state === 'uncertain'
        ? { ...entry.event, payload: { ...entry.event.payload, failed: delivery.error, issue: delivery.issue } }
        : entry.event
      return [{ row: { kind:'user', key:entry.key, event, turnId:entry.opens, handoff }, turn }]
    }
    if (entry.requestId) {
      // A pending card waits above the composer (`Session.pendingRequests`); a settled one leaves a receipt where it was asked.
      const event = requests.get(entry.requestId)!
      return event.payload.state === 'pending' ? [] : [{ row: { kind: 'receipt', key: entry.key, event }, turn }]
    }
    if (entry.itemId) {
      const row = itemRow(items.get(entry.itemId)!, isLive(turn))
      if (row.kind === 'tool' && cardTools.includes(row.item.name)) return []
      return toolCalls === 'hidden' && row.kind !== 'text' ? [] : [{ row, turn }]
    }
    const c = turns.get(turn!)?.completed
    return c ? [{ row: { kind: 'turnEnd', key: entry.key, turnId: turn!, status: c.status as 'failed' | 'interrupted',
      ...(typeof c.text === 'string' ? { text: c.text } : {}), ...(typeof c.resetsAt === 'number' ? { resetsAt: c.resetsAt } : {}) }, turn }] : []
  })

  // A settled turn folds its work behind "Trabalhou por"; its answers, the person's messages and cards stay.
  const hidden = new Set<Unit>(), folds = new Map<Unit, Extract<Row, { kind: 'fold' }>>()
  if (toolCalls !== 'hidden') for (const [turnId, turn] of turns) {
    if (!turn.completed) continue
    const own = units.filter(u => u.turn === turnId), answers = new Set<Unit>()
    let latest: Unit | undefined, previous: Unit | undefined
    for (const unit of own) {
      const { row } = unit
      if (row.kind === 'user' && latest) { answers.add(latest); latest = undefined }
      if (row.kind === 'receipt' && row.event.payload.kind === 'question' && latest && latest === previous) answers.add(latest)
      if (row.kind === 'text') latest = unit
      previous = unit
    }
    if (latest) answers.add(latest)
    const work = own.filter(u => !answers.has(u) && !['user', 'receipt', 'turnEnd'].includes(u.row.kind))
    if (!work.length) continue
    const key = `fold:${turnId}`, open = opened(key)
    folds.set(work[0], { kind: 'fold', key, turnId, open, durationMs: Number(turn.completed.durationMs) || 0,
      status: turn.completed.status as TurnStatus, sentence: runSentence(own.flatMap(u => u.row.kind === 'tool' ? [u.row.item] : []), false) })
    if (!open) for (const unit of work) hidden.add(unit)
  }
  const visible = units.flatMap(unit => {
    const fold = folds.get(unit)
    return [...fold ? [{ row: fold, turn: unit.turn }] : [], ...hidden.has(unit) ? [] : [unit]]
  })
  const rows = runs(visible, isLive)
  const running = open ? turns.get(open) : undefined
  if (open && running) rows.push({ kind: 'working', key: `working:${open}`, turnId: open, startedAt: running.startedAt })
  return rows
}

/**
 * What each rewind took out of the conversation, for "Conversas anteriores": the events from the message that
 * opened the rewound turn up to the rewind, anchored as `projectTimeline` anchors them.
 */
export function rewoundParts(events: Event[]): Event[][] {
  const parts: Event[][] = [], starts = new Map<string, number>()
  let anchor: number | undefined
  events.forEach((event, index) => {
    const p = event.payload, turnId = event.target.turnId
    if (event.kind === 'chat.message' && (p.role === 'user' || p.role === 'result' || p.role === 'session') && p.steer !== true && !(turnId && starts.has(turnId)))
      anchor ??= index
    if (event.kind === 'turn.started' && turnId) { starts.set(turnId, anchor ?? index); anchor = undefined }
    if (event.kind === 'chat.rewound') {
      const from = starts.get(String(p.fromTurnId))
      if (from !== undefined) parts.push(events.slice(from, index))
      anchor = undefined
    }
  })
  return parts
}
