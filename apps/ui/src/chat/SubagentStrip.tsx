import { t } from '../settings/text'
import { useEffect, useState } from 'react'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { duration } from './labels'
import { subagentTab, taskKey, type SubagentTask } from './subagents'

/** The clock, ticking each second while `live`. */
export function useNow(live: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!live) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [live])
  return now
}

/** "<N> subagente(s) rodando" above the queue while the session's subagents run, one chip each with its time; a chip opens its tab. */
export function SubagentStrip({ session, open }: { session: Session; open?: (task: SubagentTask) => void }) {
  const running = session.tasks.filter(t => t.state === 'running')
  const now = useNow(running.length > 0)
  if (!running.length) return null
  return <section className="subagent-strip" aria-label={t('runningSubagents')}>
    <span className="subagent-count">{running.length === 1 ? t('oneSubagentRunning') : t('runningSubagentCount', running.length)}</span>
    <ul>{running.map(task => <li key={taskKey(task)}>
      <button type="button" className="subagent-chip" title={task.description} disabled={!open || !subagentTab(task)} onClick={() => open?.(task)}>
        <Icon name="tasks"/><span>{task.description}</span><time>{duration(now - task.startedAt)}</time></button>
      {!subagentTab(task)&&<small>{t('agentTaskNoHistory')}</small>}
    </li>)}</ul>
  </section>
}
