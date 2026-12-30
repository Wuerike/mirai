import {useChatFile} from './ChatLink'
import { t } from '../settings/text'
import { useContext, useMemo } from 'react'
import { type Event, type WorkspaceTab } from '@mirai/contracts'
import type { Session } from '../navigation'
import { SessionDefaultsContext } from '../sessions/defaults'
import { duration } from './labels'
import {SubagentIssue} from './SubagentIssue'
import { taskHistory, summaryLine, taskStates } from './subagents'
import { useNow } from './SubagentStrip'
import { Timeline, type MarkdownActions } from './TimelineView'
import { PendingDock } from './PendingDock'

/**
 * A subagent in its own tab: description, state, time and the summary it ended with, over its read-only timeline
 * (the session's events re-rooted at the Agent call), live while it runs; a card the subagent waits on shows below it.
 */
export function SubagentView({ tab, events, session, open, archived }: {
  tab: Extract<WorkspaceTab, { kind: 'subagent' }>; events: Event[]; session?: Session; open: (tab: WorkspaceTab) => void; archived?: boolean
}) {
  const { sessionId, conversationId } = tab.target
  const {task,rooted}=useMemo(()=>taskHistory(events,tab),[events,tab])
  const problem=!task?'missing':task.state==='running'||task.state==='completed'?undefined:task.state
  const review=session&&!session.ended?()=>open({kind:'session',target:session.target}):undefined
  const running = task?.state === 'running'
  const now = useNow(running)
  const { toolCalls } = useContext(SessionDefaultsContext)
  const markdown: MarkdownActions = { languages: [], runCommand: async () => {},
    onFile:useChatFile(tab.target,open)}
  return <section className="conversation-body subagent-view" aria-label={t('subagent')}>
    <header className="subagent-head">
      <h2>{task?.description ?? tab.name}</h2>
      {task && <p className="subagent-meta">
        <span className={`subagent-state ${task.state}`}>{taskStates[task.state]}</span>
        <span>{duration((task.endedAt ?? (running ? now : task.at)) - task.startedAt)}</span>
        {session && <span>{session.title}</span>}
      </p>}
      {task?.summary && <p className="subagent-summary" title={task.summary}>{summaryLine(task.summary)}</p>}
      {problem&&<SubagentIssue state={problem} review={review} issue={task?.issue}/>}
    </header>
    {task&&<Timeline conversation={JSON.stringify([sessionId,conversationId,tab.toolUseId])} events={rooted} cwd={session?.cwd ?? ''} target={tab.target} markdown={markdown}
      toolCalls={toolCalls} empty={<p className="subagent-empty">{running ? t('subagentHasNoActivity') : t('noActivityRecorded')}</p>}/>}
    {!archived && session && !session.ended && session.target.conversationId===conversationId && task &&
      <PendingDock session={session} agentId={task.taskId} requests={running?session.pendingRequests.filter(r => r.payload.agentId === task.taskId):[]}/>}
  </section>
}
