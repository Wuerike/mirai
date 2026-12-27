import type { ReactNode } from 'react'
import { Button } from '../../ui'
import { Icon } from '../../Icon'
import { t } from '../../settings/text'

export function Footer({message, children}: {message?: string; children?: ReactNode}) {
  return <footer><small role="status">{message}</small><div>{children}</div></footer>
}

export function PanelLoading() {
  return <div className="agent-loading" role="status"><Icon name="refresh"/>{t('loading')}</div>
}

// Native disabled would drop keyboard focus on every refresh.
export function RefreshButton({busy,retry,onClick}:{busy:boolean; retry:boolean; onClick:()=>void}) {
  return <Button aria-disabled={busy} aria-busy={busy} onClick={busy ? undefined : onClick}>
    {t(retry?'retryQuery':'refresh')}
  </Button>
}
