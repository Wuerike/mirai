import { t } from '../settings/text'
import { useContext, useMemo } from 'react'
import { command, type Event, type WorkspaceTab } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { SessionDefaultsContext } from '../sessions/defaults'
import { duration } from './labels'
import { latestTasks, subagentEvents, summaryLine, taskStates } from './subagents'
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
  const own = useMemo(() => events.filter(e => e.kind.startsWith('chat.') && e.target.sessionId === sessionId &&
    (!conversationId || e.target.conversationId === conversationId)), [events, sessionId, conversationId])
  const task = useMemo(() => latestTasks(own).findLast(t => t.toolUseId === tab.toolUseId), [own, tab.toolUseId])
  const rooted = useMemo(() => subagentEvents(own, tab.toolUseId, task?.taskId), [own, tab.toolUseId, task?.taskId])
  const running = task?.state === 'running'
  const now = useNow(running)
  const { toolCalls } = useContext(SessionDefaultsContext)
  const markdown: MarkdownActions = { languages: [], runCommand: async () => {},
    onFile: async (href,worktreeId) => open(await window.mirai!.command(command('files.resolveLink', worktreeId ? {...tab.target,worktreeId} : tab.target, { href })) as WorkspaceTab) }
  return <section className="conversation-body subagent-view" aria-label={t("Subagente")}>
    <header className="subagent-head">
      <h2><Icon name="tasks"/>{task?.description ?? tab.name}</h2>
      {task && <p className="subagent-meta">
        <span className={`subagent-state ${task.state}`}>{taskStates[task.state]}</span>
        <span>{duration((task.endedAt ?? (running ? now : task.at)) - task.startedAt)}</span>
        {session && <span>{session.title}</span>}
      </p>}
      {task?.summary && <p className="subagent-summary" title={task.summary}>{summaryLine(task.summary)}</p>}
    </header>
    <Timeline conversation={`subagent:${sessionId}:${tab.toolUseId}`} events={rooted} cwd={session?.cwd ?? ''} target={tab.target} markdown={markdown}
      readOnly toolCalls={toolCalls} empty={<p className="subagent-empty">{running ? t("O subagente ainda não registrou atividade.") : t("Nenhuma atividade registrada.")}</p>}/>
    {!archived && session && !session.ended && session.target.conversationId===conversationId && task &&
      <PendingDock session={session} requests={session.pendingRequests.filter(r => r.payload.agentId === task.taskId)}/>}
  </section>
}
