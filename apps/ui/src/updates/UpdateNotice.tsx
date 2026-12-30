import { AnchoredPanel } from '../ui'
import type { UpdateSnapshot } from '@mirai/contracts'
import { useEffect, useRef, useState,useSyncExternalStore } from 'react'
import { Icon } from '../Icon'
import { locale } from '../settings/locale'
import { t } from '../settings/text'
import {checkController} from './checkRecovery'
import {UpdateCheckIssue} from './UpdateCheckIssue'
import { UpdateDetails,useUpdateActions } from './UpdateDetails'
import { updateView } from './model'

function SubscriptionFailure({issue,recover}:Pick<React.ComponentProps<typeof UpdateCheckIssue>,'issue'|'recover'>){
 const [open,show]=useState(false)
 const trigger=useRef<HTMLButtonElement>(null)
 return <>
  <button type="button" className="update-notice" data-warning ref={trigger} aria-haspopup="dialog" aria-expanded={open} onClick={()=>show(!open)}>
   <Icon name="alert"/><span>{t('updateReconnect')}</span>
  </button>
  {open&&<AnchoredPanel className="update-panel" label={t('updateTitle')} trigger={trigger}
   onDismiss={reason=>{show(false);if(reason==='escape')trigger.current?.focus()}}>
   <UpdateCheckIssue issue={issue} recover={recover}/>
  </AnchoredPanel>}
 </>
}
export function UpdateNotice({inline}:{inline?:boolean}) {
  const [controller]=useState(()=>checkController(()=>window.mirai?.updates))
  const {state:input,issue,busy}=useSyncExternalStore(controller.subscribe,controller.get)
  const {action,current:state}=useUpdateActions(input)
  useEffect(()=>{
   void controller.load()
   return controller.stop
  },[controller])
  if(!state&&issue&&!inline)return <SubscriptionFailure issue={issue} recover={()=>{if(!busy)void controller.load()}}/>
  const view=state&&updateView(state,locale())
  const notice=action.issue?t('updateActionNotice'):view?.notice
  const warning=!!(action.issue||view?.error||view?.warning)
  if (!state || !notice) return null
  if(inline)return <button type="button" className="update-notice" data-warning={warning||undefined} aria-controls="update-settings" onClick={()=>{
    const target=document.getElementById('update-settings')
    target?.querySelector<HTMLButtonElement>('[data-show-offer]')?.click()
    target?.focus()
    target?.scrollIntoView({block:'nearest'})
  }}>
    <Icon name={warning?'alert':state.actions.includes('install')?'checkCircle':'pull'}/><span>{notice}</span>
  </button>
  return <NoticePanel key={state.offer?.offerId} state={state} notice={notice} warning={warning}/>
}

function NoticePanel({state,notice,warning}:{state:UpdateSnapshot; notice:string; warning:boolean}) {
  const [open,setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  return <>
    <button ref={trigger} className="update-notice" data-warning={warning||undefined} type="button" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open?'update-panel':undefined} onClick={()=>open ? close() : setOpen(true)}>
      <Icon name={warning?'alert':state.actions.includes('install')?'checkCircle':'pull'}/><span>{notice}</span>
    </button>
    {open && <AnchoredPanel trigger={trigger} id="update-panel" className="update-panel" label={t('updateTitle')}
      onDismiss={reason=>reason==='outside'?setOpen(false):close()}>
      <UpdateDetails state={state} dismiss={close} panel/>
    </AnchoredPanel>}
  </>
}
