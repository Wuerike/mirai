import { t } from '../../settings/text'
import type { ReactNode } from 'react'
import { Disclosure } from '../../ui'
import { duration } from '../labels'
import type { Row } from '../timeline'

/** A run of calls and thoughts under its summary; live and closed, only the latest row shows. */
export function WorkGroup({ row, toggle, render }: { row: Extract<Row, { kind: 'group' }>; toggle: (key: string) => void; render: (row: Row) => ReactNode }) {
  const shown = row.open ? row.rows : row.live ? row.rows.slice(-1) : []
  return <div className="work-group">
    <Disclosure expanded={row.open} onToggle={() => toggle(row.key)}>
      <span>{row.sentence}</span>
    </Disclosure>
    {!!shown.length && <div className="work-group-rows">{shown.map(member => <div key={member.key}>{render(member)}</div>)}</div>}
  </div>
}

/** "Trabalhou por 1 min 12 s · Leu 4 arquivos": the work of a settled turn, folded; imported turns have no duration. */
export function TurnFold({ row, toggle }: { row: Extract<Row, { kind: 'fold' }>; toggle: (key: string) => void }) {
  return <Disclosure turn expanded={row.open} onToggle={() => toggle(row.key)}>
    <span>{row.durationMs ? t('workedDuration', duration(row.durationMs)) : t('worked')}{row.sentence && ` · ${row.sentence}`}</span>
  </Disclosure>
}
