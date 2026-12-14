import { t } from '../settings/text'
import type { Event, Target, WorkspaceTab } from '@mirai/contracts'

export type TaskState = 'running' | 'completed' | 'failed' | 'stopped' | 'unfinished'
/** A Claude subagent as its last `chat.task` tells it; `target` is its session's, with the launching turn. */
export interface SubagentTask { taskId: string; toolUseId?: string; description: string; subagentType?: string; background: boolean
  state: TaskState; startedAt: number; endedAt?: number; summary?: string; at: number; target: Target }

export const taskStates: Record<TaskState, string> = { get running(){return t('toolRunning')}, get completed(){return t('toolCompleted')}, get failed(){return t('failed')}, get unfinished(){return t('noCompletion')}, get stopped(){return t('interrupted')} }

/** The last state of each subagent in these events, in launch order. */
export function latestTasks(events: Event[]): SubagentTask[] {
  const tasks = new Map<string, SubagentTask>()
  for (const event of events) if (event.kind === 'chat.task' && typeof event.payload.taskId === 'string')
    tasks.set(`${event.target.sessionId}:${event.payload.taskId}`, { ...event.payload as unknown as Omit<SubagentTask, 'target'>, target: event.target })
  return [...tasks.values()]
}

const without = <T extends object>(record: T, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key)) as T

/** The tab that opens this subagent; none without the Agent call that launched it. */
export function subagentTab({ target, toolUseId, description }: SubagentTask): Extract<WorkspaceTab, { kind: 'subagent' }> | undefined {
  return toolUseId ? { kind: 'subagent', target: without(target, 'turnId'), toolUseId, name: description } : undefined
}

/**
 * A session's events re-rooted at the subagent launched by `toolUseId`: the items whose parent chain reaches that call,
 * the call itself dropped as their parent (nested subagents stay nested), and the cards the subagent (`taskId`) asked.
 */
// ponytail: walks each item's parent chain on every change of the events; fine for a session's log.
export function subagentEvents(events: Event[], toolUseId: string, taskId?: string): Event[] {
  const parents = new Map<string, unknown>()
  for (const event of events) if (event.kind === 'chat.item' && typeof event.payload.itemId === 'string') parents.set(event.payload.itemId, event.payload.parentId)
  const inside = (id: unknown) => {
    for (const seen = new Set<unknown>(); typeof id === 'string' && !seen.has(id); id = parents.get(id)) {
      if (id === toolUseId) return true
      seen.add(id)
    }
    return false
  }
  return events.flatMap(event => {
    if (event.kind === 'chat.item' && inside(event.payload.parentId))
      return [event.payload.parentId === toolUseId ? { ...event, payload: without(event.payload, 'parentId') } : event]
    return event.kind === 'chat.request' && taskId && event.payload.agentId === taskId ? [event] : []
  })
}

/** The first line of a subagent's summary, without Markdown marks, for one-line places. */
export function summaryLine(summary: string) {
  return summary.split('\n').map(line => line.replace(/^[\s#>*-]+/, '').replace(/\*\*|`/g, '').trim()).find(Boolean) ?? ''
}
