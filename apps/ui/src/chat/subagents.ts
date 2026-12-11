import type { Event, Target } from '@mirai/contracts'

export type TaskState = 'running' | 'completed' | 'failed' | 'stopped' | 'unfinished'
/** A Claude subagent as its last `chat.task` tells it; `target` is its session's, with the launching turn. */
export interface SubagentTask { taskId: string; toolUseId?: string; description: string; subagentType?: string; background: boolean
  state: TaskState; startedAt: number; endedAt?: number; summary?: string; at: number; target: Target }

export const taskStates: Record<TaskState, string> = { running: 'Rodando', completed: 'Concluído', failed: 'Falhou', unfinished: 'Sem conclusão', stopped: 'Interrompido' }

/** The last state of each subagent in these events, in launch order. */
export function latestTasks(events: Event[]): SubagentTask[] {
  const tasks = new Map<string, SubagentTask>()
  for (const event of events) if (event.kind === 'chat.task' && typeof event.payload.taskId === 'string')
    tasks.set(`${event.target.sessionId}:${event.payload.taskId}`, { ...event.payload as unknown as Omit<SubagentTask, 'target'>, target: event.target })
  return [...tasks.values()]
}
