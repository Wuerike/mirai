import { t } from '../settings/text'
import { sessionKey, type Event, type Target, type WorkspaceTab } from '@mirai/contracts'

export type TaskState = 'running' | 'completed' | 'failed' | 'stopped' | 'unfinished'
/** A Claude subagent as its last `chat.task` tells it; `target` is its session's, with the launching turn. */
export interface SubagentTask { taskId: string; toolUseId?: string; description: string; subagentType?: string; background: boolean
  state: TaskState; startedAt: number; endedAt?: number; summary?: string; issue?:unknown; at: number; target: Target }

export const taskStates: Record<TaskState, string> = { get running(){return t('toolRunning')}, get completed(){return t('toolCompleted')}, get failed(){return t('failed')}, get unfinished(){return t('noCompletion')}, get stopped(){return t('interrupted')} }

export function taskKey({target,taskId}:Pick<SubagentTask,'target'|'taskId'>){
  return JSON.stringify([sessionKey(target),target.conversationId,taskId])
}

function validTime(value:unknown):value is number{
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
}
function validCall(value:unknown):value is string{
  return typeof value==='string'&&value.trim()!==''&&value.length<=256&&!value.includes('\0')
}

/** The last state of each subagent in these events, in launch order. */
export function latestTasks(events: Event[]): SubagentTask[] {
  const tasks = new Map<string, SubagentTask>()
  for (const {kind,target,payload:p} of events) {
    if(kind!=='chat.task'||typeof p.taskId!=='string'||!p.taskId.trim()||!target.sessionId)continue
    const taskId=p.taskId,key=taskKey({taskId,target})
    const state=p.state==='running'||p.state==='failed'||p.state==='stopped'||p.state==='completed'?p.state:'unfinished'
    const at=validTime(p.at)?p.at:validTime(p.startedAt)?p.startedAt:0
    const task:SubagentTask={target,taskId,state,at,startedAt:validTime(p.startedAt)?Math.min(at,p.startedAt):at,
      background:p.background===true,description:typeof p.description==='string'&&p.description.trim()?p.description:t('subagent')}
    if(validTime(p.endedAt)&&p.endedAt>=task.startedAt)task.endedAt=p.endedAt
    if(validCall(p.toolUseId))task.toolUseId=p.toolUseId
    if(typeof p.subagentType==='string')task.subagentType=p.subagentType
    if(state==='completed'&&typeof p.summary==='string'&&p.summary.trim())task.summary=p.summary
    if(p.issue)task.issue=p.issue
    tasks.set(key,task)
  }
  const calls=new Map<string,SubagentTask>()
  for(const task of tasks.values()){
    if(!task.toolUseId)continue
    const key=taskKey({target:task.target,taskId:task.toolUseId})
    const previous=calls.get(key)
    if(previous){previous.toolUseId=undefined;task.toolUseId=undefined}
    else calls.set(key,task)
  }
  return [...tasks.values()]
}

export function taskHistory(events:Event[],tab:Extract<WorkspaceTab,{kind:'subagent'}>){
  const key=sessionKey(tab.target)
  const own=events.filter(e=>e.kind.startsWith('chat.')&&sessionKey(e.target)===key&&
    e.target.conversationId===tab.target.conversationId)
  const task=latestTasks(own).find(t=>t.toolUseId===tab.toolUseId)
  return {task,rooted:task?subagentEvents(own,tab.toolUseId,task.taskId):[]}
}

const without = <T extends object>(record: T, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key)) as T

/** The tab that opens this subagent; none without the Agent call that launched it. */
export function subagentTab({ target, toolUseId, description }: SubagentTask): Extract<WorkspaceTab, { kind: 'subagent' }> | undefined {
  return validCall(toolUseId)&&target.sessionId&&target.workspaceId ? { kind: 'subagent', target: without(target, 'turnId'), toolUseId, name: description } : undefined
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
