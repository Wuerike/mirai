import type { UpdateSnapshot } from '@mirai/contracts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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

export function UpdateNotice() {
  const state = useUpdates()
  const notice = state && updateView(state,locale()).notice
  if (!state || !notice) return null
  return <NoticePanel key={state.offer?.offerId} state={state} notice={notice}/>
}

function NoticePanel({state,notice}:{state:UpdateSnapshot; notice:string}) {
  const [open,setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    if (!open) return
    panel.current?.querySelector<HTMLButtonElement>('.icon-button')?.focus()
    function outside(event:PointerEvent) {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown',outside,true)
    return () => document.removeEventListener('pointerdown',outside,true)
  },[open])
  useLayoutEffect(()=>{
    // A state change can remove the button that held the focus.
    if (open && document.activeElement===document.body) panel.current?.querySelector<HTMLButtonElement>('.icon-button')?.focus()
  })
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  return <>
    <button ref={trigger} className="update-notice" type="button" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open?'update-panel':undefined} onClick={()=>open ? close() : setOpen(true)}>
      <Icon name={state.actions.includes('install')?'checkCircle':'pull'}/><span>{notice}</span>
    </button>
    {open && <dialog open ref={panel} id="update-panel" className="update-panel" aria-label={t('updateTitle')}
      onKeyDown={event=>{
        if (event.key==='Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}>
      <UpdateDetails state={state} dismiss={close} panel/>
    </dialog>}
  </>
}
