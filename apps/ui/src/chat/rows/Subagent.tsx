import type { ReactNode } from 'react'
import { Icon } from '../../Icon'
import { runSentence, toolLabel } from '../labels'
import type { Row } from '../timeline'

type TaskRow = Extract<Row, { kind: 'tool' }> & { subagent: NonNullable<Extract<Row, { kind: 'tool' }>['subagent']> }

/**
 * A Task call with its subagent's work: "Delegando <descrição> · Lendo <caminho>" while it runs,
 * "Delegou <descrição> · <frase>" once done; expands to the subagent's own timeline, indented.
 */
export function SubagentRow({ row, cwd, toggle, render }: { row: TaskRow; cwd: string; toggle: (key: string) => void; render: (row: Row) => ReactNode }) {
  const { item, subagent } = row, label = toolLabel(item, cwd), running = item.state === 'running'
  const latest = subagent.tools.at(-1), now = latest && running ? toolLabel(latest, cwd) : undefined
  const detail = now ? `${now.verb}${now.target ? ` ${now.target}` : ''}` : running ? '' : runSentence(subagent.tools, false)
  return <div className={`tool-row subagent-row${running ? ' running' : ''}${label.failed ? ' failed' : ''}`}>
    <div className="tool-line">
      <button type="button" className="tool-toggle" aria-expanded={subagent.open} onClick={() => toggle(row.key)}>
        <Icon name={label.icon}/><span className={running ? 'tool-verb shimmer' : 'tool-verb'}>{label.verb}</span>
        {label.target && <span className="tool-target">{label.target}</span>}
        {detail && <span className="subagent-detail">· {detail}</span>}
      </button>
      {label.failed && <span className="tool-failed"><Icon name="x"/></span>}
      <button type="button" className="tool-chevron" tabIndex={-1} aria-hidden="true" onClick={() => toggle(row.key)}><Icon name="chevronRight"/></button>
    </div>
    {subagent.open && <div className="subagent-rows">{subagent.rows.map(member => <div key={member.key}>{render(member)}</div>)}</div>}
  </div>
}
