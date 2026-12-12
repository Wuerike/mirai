import { t } from '../settings/text'
import { useEffect, useState } from 'react'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { duration } from './labels'
import type { SubagentTask } from './subagents'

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
  return <section className="subagent-strip" aria-label={t("Subagentes rodando")}>
    <span className="subagent-count">{running.length === 1 ? t("1 subagente rodando") : t("{0} subagentes rodando", running.length)}</span>
    <ul>{running.map(task => <li key={task.taskId}>
      <button type="button" className="subagent-chip" title={task.description} disabled={!open || !task.toolUseId} onClick={() => open?.(task)}>
        <Icon name="tasks"/><span>{task.description}</span><time>{duration(now - task.startedAt)}</time></button>
    </li>)}</ul>
  </section>
}
