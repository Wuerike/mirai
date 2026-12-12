import { t } from '../../settings/text'
import { useEffect, useState } from 'react'
import { Icon } from '../../Icon'
import { duration } from '../labels'
import type { ThinkingItem } from '../timeline'

/** "Pensando…" while the block streams, "Pensou por N s" once it ends; expands to the reasoning. */
export function Thinking({ item, live }: { item: ThinkingItem; live: boolean }) {
  const [open, setOpen] = useState(false)
  const preview = live ? item.text.trim().split('\n').at(-1) : ''
  const label = live ? t("Pensando…") : item.endedAt ? t("Pensou por {0}", duration(item.endedAt - item.startedAt)) : t("Pensou")
  return <div className="thinking-row">
    <button type="button" className="fold-toggle" aria-expanded={item.text ? open : undefined} onClick={() => item.text && setOpen(!open)}>
      <Icon name="brain"/><span className={live ? 'shimmer' : undefined}>{label}</span>
      {preview && !open && <span className="thinking-preview">{preview}</span>}
      {!!item.text && <Icon name="chevronRight"/>}
    </button>
    {open && <div className="thinking-text">{item.text}</div>}
  </div>
}

/** "Trabalhando · 12 s" at the end of a running turn, ticking each second. */
export function Working({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <div className="working-row" role="status"><span className="shimmer">{t("Trabalhando ·")} {duration(now - startedAt)}</span></div>
}
