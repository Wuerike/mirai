import { t } from '../settings/text'
import type { Event } from '@mirai/contracts'
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import type { Session } from '../navigation'
import { RequestCard } from './RequestCard'
import {draftText} from './questionDraft'
import {Recovery} from '../ui'
import {ResponseIssue} from './ResponseIssue'
import {responseController} from './responseRecovery'
import {composerFieldId,composerKey} from './composerTarget'

type Props={session:Session;requests?:Event[];agentId?:string}

/** A response can arrive after its card disappeared or the user opened a different tab. */
export function PendingDock(props:Props){
  return <Dock key={composerKey(props.session.target)} {...props}/>
}

function Dock({session,requests=session.pendingRequests,agentId}:Props){
  const [controller]=useState(()=>responseController(session.target,req=>window.mirai!.command(req)))
  const entries=useSyncExternalStore(controller.subscribe,controller.snapshot)
  const messages=useRef(new Map<string,HTMLDivElement>())
  const owner=useRef<HTMLElement>(null)
  const focus=useRef<{id:string;selector:string}|undefined>(undefined)
  const first=requests.find(item=>!entries.some(row=>row.closed&&row.requestId===item.payload.requestId))
  const id=String(first?.payload.requestId)
  const requestAgent=typeof first?.payload.agentId==='string'?first.payload.agentId:undefined
  const active=entries.find(item=>item.requestId===id)
  const issues=entries.filter(item=>item.issue&&(!agentId||agentId===item.agentId)&&
    (item.requestId===id||item.closed||!requests.some(event=>event.payload.requestId===item.requestId)))
  useEffect(()=>{
    for(const item of entries)if(!item.busy&&!item.issue&&!session.pendingRequests.some(event=>event.payload.requestId===item.requestId))
      controller.forget(item.requestId)
  },[controller,entries,session.pendingRequests])
  useLayoutEffect(()=>{
    const next=focus.current
    if(!next||entries.some(item=>item.requestId===next.id&&item.busy))return
    focus.current=undefined
    if(document.activeElement!==document.body&&!document.activeElement?.closest('.response-issue'))return
    const destination=messages.current.get(next.id)?.querySelector('button')??(
      next.id===id?owner.current?.querySelector<HTMLElement>(next.selector):undefined)
    const el=destination??owner.current??(!agentId?document.getElementById(composerFieldId(session.key)):null)
    el?.focus()
    el?.scrollIntoView({block:'nearest'})
  })
  if(!first&&!issues.length)return null
  const count=requests.length
  return <>
  {first&&<section className="pending-dock" ref={owner} tabIndex={-1} aria-label={t('pendingRequest')}>
    {first&&count>1&&<p className="pending-count">{t('firstOfTotal')} {count}</p>}
    {first&&<RequestCard key={id} event={first} locked={!!(active?.busy||active?.issue)} draft={active?.draft} edit={draft=>controller.edit(id,draft,requestAgent)} reason={active?.reason}
      denying={active?.decision==='deny'} respond={payload=>{
        focus.current={id,selector:'.request-header'}
        return controller.respond(id,payload,requestAgent)
      }}/>}
  </section>}
  {issues.map(item=>item.issue&&<Recovery key={item.requestId} source={session.title}>
    <div ref={node=>{
      if(!node)return
      messages.current.set(item.requestId,node)
      return ()=>{messages.current.delete(item.requestId)}
    }}>
    <ResponseIssue issue={item.issue}
      question={item.decision==='answer'} retained={item.closed||item.requestId!==id?draftText(item.draft):undefined}
      removed={item.requestId!==id} busy={item.busy} recover={()=>{
        focus.current={id:item.requestId,selector:item.decision==='answer'?
          ([...item.draft?.typed.values()??[]].some(t=>t.trim())?'[data-written=true]':
            item.draft&&[...item.draft.chosen.values()].some(answers=>answers.length)?'.request-options [aria-pressed=true]':'[data-request-other]'):
          item.decision==='deny'?'.request-deny input':
          item.decision==='allowSession'?'[data-decision=allowSession]':'[data-decision=allow]'}
        void controller.review(item.requestId,session.pendingRequests.some(event=>event.payload.requestId===item.requestId))
      }}/>
    </div>
  </Recovery>)}
  </>
}
