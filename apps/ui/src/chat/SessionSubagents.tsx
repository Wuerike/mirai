import { t } from '../settings/text'
import { useState } from 'react'
import { tabKey, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { duration } from './labels'
import { subagentTab, summaryLine, taskStates, type SubagentTask } from './subagents'
import { useNow } from './SubagentStrip'

const recent = 20

export function SessionSubagents({ tasks, sessionTitle, selected, open }: {
  tasks: SubagentTask[]; sessionTitle: string; selected?: string | null; open: (tab: WorkspaceTab) => void
}) {
  const [all, setAll] = useState(false)
  const running = tasks.filter(t => t.state === 'running').sort((a, b) => b.startedAt - a.startedAt)
  const finished = tasks.filter(t => t.state !== 'running').sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))
  const now = useNow(running.length > 0)
  const ordered = [...running, ...finished], shown = all ? ordered : ordered.slice(0, recent)
  return <div className="nav-subagents">
    <ul aria-label={t('subagentsForSession', sessionTitle)}>{shown.map(task => {
      const tab = subagentTab(task)
      return <li key={task.taskId} className={task.state}>
        <button type="button" className="nav-session" disabled={!tab} aria-current={tab && tabKey(tab) === selected ? 'page' : undefined}
          title={task.summary ?? task.description} onClick={() => tab && open(tab)}>
          <Icon name="tasks"/><span className="nav-session-title">{task.description}</span>
          <small className="nav-status">{taskStates[task.state]} · {duration((task.endedAt ?? (task.state === 'running' ? now : task.at)) - task.startedAt)}</small>
          {task.state !== 'running' && task.summary && <small className="nav-status summary">{summaryLine(task.summary)}</small>}
        </button>
      </li>
    })}</ul>
    {tasks.length > recent && <button type="button" className="nav-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('showLess') : t('showAllWithCount', tasks.length)}</button>}
  </div>
}
