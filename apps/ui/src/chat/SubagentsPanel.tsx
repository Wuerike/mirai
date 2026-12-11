import { useMemo, useState } from 'react'
import type { Event, WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { sessionKey, type Session } from '../navigation'
import { duration } from './labels'
import { latestTasks, subagentTab, summaryLine, taskStates } from './subagents'
import { useNow } from './SubagentStrip'

const recent = 20

/** "Subagentes" in the explorer: the activity's 20 latest Claude subagents, running first, then the latest to finish; "Ver todos" lists every one. */
export function SubagentsPanel({ workspaceId, events, sessions, open }: {
  workspaceId: string; events: Event[]; sessions: Session[]; open: (tab: WorkspaceTab) => void
}) {
  const [all, setAll] = useState(false)
  const tasks = useMemo(() => latestTasks(events.filter(e => e.kind === 'chat.task' && e.target.workspaceId === workspaceId)), [events, workspaceId])
  const running = tasks.filter(t => t.state === 'running').sort((a, b) => b.startedAt - a.startedAt)
  const finished = tasks.filter(t => t.state !== 'running').sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))
  const now = useNow(running.length > 0)
  const ordered = [...running, ...finished], shown = all ? ordered : ordered.slice(0, recent)
  return <section aria-label="Subagentes" className="workspace-subagents"><h2>Subagentes</h2>
    {!tasks.length && <p className="field-hint">Nenhum subagente nesta atividade.</p>}
    <ul>{shown.map(task => {
      const tab = subagentTab(task), title = sessions.find(s => s.key === sessionKey(task.target))?.title
      return <li key={`${task.target.sessionId}:${task.taskId}`} className={task.state}>
        <button type="button" disabled={!tab} title={task.summary ?? task.description} onClick={() => tab && open(tab)}>
          <Icon name="tasks"/><span><strong>{task.description}</strong>
            <small>{[title, taskStates[task.state], duration((task.endedAt ?? (task.state === 'running' ? now : task.at)) - task.startedAt)].filter(Boolean).join(' · ')}</small>
            {task.state !== 'running' && task.summary && <small className="summary">{summaryLine(task.summary)}</small>}</span>
        </button>
      </li>
    })}</ul>
    {tasks.length > recent && <button type="button" className="ghost-button" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver todos (${tasks.length})`}</button>}
  </section>
}
