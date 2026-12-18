import {useRetryDeadline} from './useRetryDeadline'
import type { UpdateSnapshot } from '@mirai/contracts'
import { useState } from 'react'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { updateView } from './model'
import './updates.css'

type Props = {
  state:UpdateSnapshot
  dismiss:() => void
  panel?:boolean
}

export function UpdateDetails({state,dismiss,panel}:Props) {
  const [failed,setFailed] = useState(false)
  useRetryDeadline(state.retryAt)
  const view = updateView(state,locale())
  const controls = view.buttons.map(({label,action,disabled}) => {
    const primary = action==='install' || action==='download' || action==='retry'
    const style = primary ? 'primary' : action==='notes' ? 'update-notes' : action==='defer' ? 'ghost-button' : undefined
    const invoke = async () => {
      if (action==='close') return dismiss()
      setFailed(false)
      try {
        await window.mirai!.updates!.act(action,state.offer?.offerId)
      } catch {
        setFailed(true)
      }
    }
    return <button key={action} type="button" data-update-action={action} className={style} disabled={disabled} onClick={invoke}>
      {action==='download' && <Icon name="pull"/>}{label}{action==='notes' && <Icon name="external"/>}
    </button>
  })
  return <div className="update-details">
    <header>
      <img src="./mirai.svg" width="40" height="40" alt=""/>
      <div><h2 aria-live="polite">{view.title}</h2>{panel && <p>{view.installed}</p>}</div>
      {panel && <button type="button" className="icon-button" aria-label={t('close')} onClick={dismiss}><Icon name="close"/></button>}
    </header>
    {view.file && <p className="update-file"><Icon name="files"/>{view.file}</p>}
    {view.progress && <>
      <p><strong>{view.percent}%</strong> {view.progress}</p>
      <progress aria-label={view.title} aria-valuetext={view.progress} max={state.offer!.size} value={state.received}/>
    </>}
    {view.error && <p role="alert">{view.error}</p>}
    {failed && <p role="alert">{t('updateActionError')}</p>}
    {view.warning && <p role="status" className="attention-text"><Icon name="alert"/>{view.warning}</p>}
    {view.verified && <p role="status"><Icon name="checkCircle"/>{t('updateVerified')}</p>}
    {view.hint && <p>{view.hint}</p>}
    {controls.length>0 && <div className="actions">{controls}</div>}
  </div>
}
