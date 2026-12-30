import { Button } from '../ui'
import { t } from '../settings/text'
import { useId, useState } from 'react'
import { tabKey, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import { duration } from './labels'
import { subagentTab, taskKey, summaryLine, taskStates, type SubagentTask } from './subagents'
import { useNow } from './SubagentStrip'
import { treeExpansionForKey } from '../explorer/rules'

const recent = 20

export function SessionSubagents({ tasks, sessionTitle, selected, selectedConversation, expanded, expand, open }: {
  tasks: SubagentTask[]; sessionTitle: string; selected?: string | null; selectedConversation?:string; expanded:boolean; expand:(value:boolean)=>void; open: (tab: WorkspaceTab) => void
}) {
  const [all, setAll] = useState(false)
  const listId=useId()
  const running = tasks.filter(t => t.state === 'running').sort((a, b) => b.startedAt - a.startedAt)
  const finished = tasks.filter(t => t.state !== 'running').sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))
  const now = useNow(expanded&&running.length > 0)
  const ordered = [...running, ...finished], shown = all ? ordered : ordered.slice(0, recent)
  const signal=!expanded&&running.length>0
  const runningLabel=running.length===1 ? t('oneSubagentRunning') : t('runningSubagentCount',running.length)
  return <div className="nav-subagents">
    <button type="button" className="nav-subagents-toggle" aria-label={t('subagentsForSession',sessionTitle)}
      aria-expanded={expanded} aria-controls={listId} aria-describedby={signal ? listId+'-running' : undefined} onClick={()=>expand(!expanded)} onKeyDown={event=>{
        const next=treeExpansionForKey(event.key,expanded)
        if(next!==undefined){event.preventDefault();expand(next)}
      }}>
      <Icon name={expanded?'chevron':'chevronRight'}/><span>{t('sessionSubagentsLabel')}</span>
      {signal&&<small className="nav-subagent-running" title={runningLabel}><span aria-hidden="true">{running.length}</span><span className="sr-only" id={listId+'-running'}>{runningLabel}</span></small>}
    </button>
    <ul id={listId} hidden={!expanded} aria-label={t('subagentsForSession', sessionTitle)}>{shown.map(task => {
      const tab = subagentTab(task)
      return <li key={taskKey(task)} data-unavailable={!tab} className={task.state}>
        <button type="button" className="nav-session" disabled={!tab} aria-current={tab && selectedConversation===tab.target.conversationId && tabKey(tab) === selected ? 'page' : undefined}
          title={task.summary ?? task.description} onClick={() => tab && open(tab)}>
          <Icon name="tasks"/><span className="nav-session-title">{task.description}</span>
          <small className="nav-status">{taskStates[task.state]} · {duration((task.endedAt ?? (task.state === 'running' ? now : task.at)) - task.startedAt)}</small>
          {!tab&&<small className="nav-status">{t('agentTaskNoHistory')}</small>}
          {task.state === 'completed' && task.summary && <small className="nav-status summary">{summaryLine(task.summary)}</small>}
        </button>
      </li>
    })}</ul>
    {expanded && tasks.length > recent && <Button data-nav-more variant="ghost" size="xs" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('showLess') : t('showAllWithCount', tasks.length)}</Button>}
  </div>
}
