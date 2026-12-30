import { t } from '../../settings/text'
import {SubagentIssue} from '../SubagentIssue'
import { Disclosure } from '../../ui'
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
      <Disclosure tool expanded={subagent.open} onToggle={() => toggle(row.key)}>
        <Icon name={label.icon}/><span className="tool-verb">{item.state==='interrupted'?t('interrupted'):item.state==='unfinished'?t('noCompletion'):label.verb}</span>
        {label.target && <span className="tool-target">{label.target}</span>}
        {detail && <span className="subagent-detail">· {detail}</span>}
      </Disclosure>
      {label.failed && <span className="tool-failed"><Icon name="x"/></span>}
    </div>
    {item.state!=='completed'&&item.state!=='running'&&<SubagentIssue state={item.state==='interrupted'?'stopped':item.state} issue={item.issue}/>}
    {subagent.open && <div className="subagent-rows">{subagent.rows.map(member => <div key={member.key}>{render(member)}</div>)}</div>}
  </div>
}
