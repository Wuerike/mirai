import type {Target} from '@mirai/contracts'
import {useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {t} from '../settings/text'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {Button,Notice,Recovery} from '../ui'
import {composerKey} from './composerTarget'
import {historyController} from './historyRecovery'

function hint({cause,outcome}:ActionReport){
  if(outcome==='unknown')return 'historyUnknown'
  if(cause==='noEarlierConversationsInThisSession')return 'historyEmpty'
  if(cause==='activityArchived')return 'historyArchived'
  if(outcome==='unavailable')return 'historyGone'
  if(cause==='EACCES')return 'historyDenied'
  if(cause==='ENOSPC')return 'historyStorage'
  return 'historyRefused'
}

export function HistoryIssue({issue,recover,busy=false,connected=true}:{
  issue:ActionReport;recover:()=>void;busy?:boolean;connected?:boolean
}){
  const [details,show]=useState(false)
  const verify=issue.outcome==='unknown'
  const locked=busy||verify&&!connected
  return <div className="history-issue" data-operation={issue.operation} data-outcome={issue.outcome} data-density="compact">
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-busy={busy} aria-disabled={locked} onClick={()=>{if(!locked)recover()}}>
        {t(busy?'loading':verify?'creationCheck':issue.outcome==='unavailable'?'close':'historyReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(hint(issue))}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
}

// A tab may be hidden or closed before the service confirms consent.
const pending=new Map<string,ReturnType<typeof historyController>>()
export function HistoryAccess({target,allowed,connected}:{target:Target;allowed:boolean;connected:boolean}){
  const key=composerKey(target)
  const [controller]=useState(()=>pending.get(key)??historyController(target,request=>window.mirai!.command(request)))
  const state=useSyncExternalStore(controller.subscribe,controller.get,controller.get)
  const container=useRef<HTMLDivElement>(null)
  const restore=useRef(false)
  useLayoutEffect(()=>{
    if(allowed)controller.confirm()
    if(allowed||state.dismissed)pending.delete(key)
    if(!restore.current||!allowed&&state.busy)return
    restore.current=false
    if(document.activeElement!==document.body)return
    const root=container.current
    const button=root?.querySelector<HTMLElement>('button')
    ;(button??root?.closest('.conversation-body')?.querySelector<HTMLElement>('.composer-field textarea'))?.focus({preventScroll:true})
  },[controller,allowed,key,state])
  function act(){
    if(state.busy)return
    restore.current=true
    if(state.issue?.outcome==='unknown')void controller.verify()
    else if(state.issue)controller.review()
    else if(connected){
      pending.set(key,controller)
      void controller.allow()
    }
  }
  const hidden=allowed||state.allowed||state.dismissed
  return <div className={hidden?undefined:'history-access'} ref={container} hidden={hidden}>
    {!hidden&&state.issue&&<Recovery><HistoryIssue issue={state.issue} recover={act} connected={connected} busy={state.busy}/></Recovery>}
    {!hidden&&<Notice tone="warn" actions={<Button data-allow-history="" disabled={!connected||!!state.issue} aria-disabled={state.busy}
        aria-busy={state.busy} onClick={act}>{t(state.busy?'loading':'allowReading')}</Button>}>
        <p>{t('earlierConversationAccessHint')}</p>
      </Notice>}
  </div>
}
