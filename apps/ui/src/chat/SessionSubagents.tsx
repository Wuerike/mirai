import { t } from '../settings/text'
import { useId, useState } from 'react'
import { tabKey, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { duration } from './labels'
import { subagentTab, summaryLine, taskStates, type SubagentTask } from './subagents'
import { useNow } from './SubagentStrip'
import { treeExpansionForKey } from '../explorer/rules'

const recent = 20

export function SessionSubagents({ tasks, sessionTitle, selected, expanded, expand, open }: {
  tasks: SubagentTask[]; sessionTitle: string; selected?: string | null; expanded:boolean; expand:(value:boolean)=>void; open: (tab: WorkspaceTab) => void
}) {
  const [all, setAll] = useState(false)
  const listId=useId()
  const running = tasks.filter(t => t.state === 'running').sort((a, b) => b.startedAt - a.startedAt)
  const finished = tasks.filter(t => t.state !== 'running').sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))
  const now = useNow(expanded&&running.length > 0)
  const ordered = [...running, ...finished], shown = all ? ordered : ordered.slice(0, recent)
  const runningLabel=running.length===1 ? t('oneSubagentRunning') : t('runningSubagentCount',running.length)
  return <div className="nav-subagents">
    <button type="button" className="nav-subagents-toggle" aria-label={t('subagentsForSession',sessionTitle)}
      aria-expanded={expanded} aria-controls={listId} onClick={()=>expand(!expanded)} onKeyDown={event=>{
        const next=treeExpansionForKey(event.key,expanded)
        if(next!==undefined){event.preventDefault();expand(next)}
      }}>
      <Icon name={expanded?'chevron':'chevronRight'}/><span>{t('sessionSubagentsLabel')}</span>
      {!expanded&&running.length>0&&<small className="nav-subagent-running" aria-label={runningLabel} title={runningLabel}>{running.length}</small>}
    </button>
    <ul id={listId} hidden={!expanded} aria-label={t('subagentsForSession', sessionTitle)}>{shown.map(task => {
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
    {expanded && tasks.length > recent && <button type="button" className="nav-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('showLess') : t('showAllWithCount', tasks.length)}</button>}
  </div>
}
