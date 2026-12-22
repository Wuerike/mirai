import { AnchoredPanel } from '../ui'
import type { UpdateSnapshot } from '@mirai/contracts'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import { UpdateDetails } from './UpdateDetails'
import { updateView } from './model'

export function useUpdates() {
  const [state,setState] = useState<UpdateSnapshot>()
  useEffect(() => window.mirai?.updates?.subscribe(setState),[])
  return state
}

export function UpdateNotice({inline}:{inline?:boolean}) {
  const state = useUpdates()
  const notice = state && updateView(state,locale()).notice
  if (!state || !notice) return null
  if(inline)return <button type="button" className="update-notice" aria-controls="update-settings" onClick={()=>{
    const target=document.getElementById('update-settings')
    target?.querySelector<HTMLButtonElement>('[data-show-offer]')?.click()
    target?.focus()
    target?.scrollIntoView({block:'nearest'})
  }}>
    <Icon name={state.actions.includes('install')?'checkCircle':'pull'}/><span>{notice}</span>
  </button>
  return <NoticePanel key={state.offer?.offerId} state={state} notice={notice}/>
}

function NoticePanel({state,notice}:{state:UpdateSnapshot; notice:string}) {
  const [open,setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  return <>
    <button ref={trigger} className="update-notice" type="button" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open?'update-panel':undefined} onClick={()=>open ? close() : setOpen(true)}>
      <Icon name={state.actions.includes('install')?'checkCircle':'pull'}/><span>{notice}</span>
    </button>
    {open && <AnchoredPanel trigger={trigger} id="update-panel" className="update-panel" label={t('updateTitle')}
      onDismiss={reason=>reason==='outside'?setOpen(false):close()}>
      <UpdateDetails state={state} dismiss={close} panel/>
    </AnchoredPanel>}
  </>
}
