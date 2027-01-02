import { Input, IconButton, Button, DialogFooter, Dialog, Notice, Recovery } from '../ui'
import type { ReorderProps } from '../workspaces/OrderedSection'
import { Icon } from '../Icon'
import { t } from '../settings/text'
import { command, type Target, type TitleDecision } from '@mirai/contracts'
import { createPortal } from 'react-dom'
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityItemRow } from '../ActivityItemRow'
import type { Session } from '../navigation'
import type { SessionNotice } from './notifications'
import { SessionDefaultsContext } from './defaults'
import {lifecycle,lifecycleKey} from './lifecycleRecovery'
import {LifecycleIssue} from './LifecycleIssue'
import { composerFieldId } from '../chat/composerTarget'
import type {Command} from '@mirai/contracts'
import {useSyncExternalStore} from 'react'
import {locale} from '../settings/locale'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {resolveTitleDecision} from './titleDecision'

export function useCreateSession(target:Target) {
  const {accessMode,provider,model,effort}=useContext(SessionDefaultsContext)
  const retry=useRef<{key:string;id:string}>(undefined)
  return async () => {
    const key=JSON.stringify([target.environmentId,target.workspaceId,accessMode,provider,model,effort])
    if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()}
    const result=await window.mirai!.command(command('session.create',target,{accessMode,provider,...model&&{model},...effort&&{effort}},retry.current.id))
    retry.current=undefined
    return result.target as Target
  }
}

export function SessionLink({session,current,open,reorder,alert}:{reorder:ReorderProps;session:Session;current:boolean;open:()=>void;alert?:SessionNotice['reason']}) {
  const approval=session.pendingRequests.some(request=>request.payload.kind==='approval')
  const question=session.pendingRequests.some(request=>request.payload.kind==='question')
  return <button type="button" className="nav-session" {...reorder} title={session.title} data-session-alert={alert}
    aria-description={alert ? t(alert) : undefined} aria-current={current ? 'page' : undefined} onClick={open}>
    <Icon name="chat"/><span className="nav-session-title">{session.title}</span>
    {(approval || question) && <small className="nav-status">
      {approval && <span className="attention">{t('approvalPending')}</span>}
      {question && <span className="attention">{approval && ' · '}{t('questionPending')}</span>}
    </small>}
  </button>
}

export function SessionRow({session,archived,connected,resolve,children}:{
  resolve:()=>void;session:Session;archived?:boolean;connected:boolean;children:ReactNode
}){
  const {target}=session
  const attempt=useSyncExternalStore(lifecycle.subscribe,lifecycle.get,lifecycle.get).get(lifecycleKey(target))
  const failure=attempt?.operation==='session.end'?attempt.failure:undefined
  const row=useRef<HTMLDivElement>(null)
  function recover(){
    if(!failure)return
    if(failure.issue.outcome==='unknown'){void lifecycle.run(target,'session.end',true);return}
    lifecycle.review(target)
    if(failure.blockers.length)resolve()
    else requestAnimationFrame(()=>row.current?.querySelector<HTMLButtonElement>('[data-end-session]')?.focus())
  }
  return <div ref={row}>
    <ActivityItemRow kind="sessão" name={session.title} disabled={!connected}
      target={archived?undefined:target} endDisabled={!!attempt}
      end={archived?undefined:()=>lifecycle.run(target,'session.end')}>{children}</ActivityItemRow>
    {failure&&<Recovery source={session.title}><LifecycleIssue {...failure.issue} operation="session.end" issue={failure.issue} blockers={failure.blockers}
      recover={recover} busy={attempt?.busy||!connected}/></Recovery>}
  </div>
}

export function ActivityResume({title,sessions,activeSessions,connected,open}:{
  title:string;sessions:Session[];activeSessions:Session[];connected:boolean;open:(target:Target)=>void
}){
  const [show,setShow]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  const entries=useSyncExternalStore(lifecycle.subscribe,lifecycle.get,lifecycle.get)
  const resolving=activeSessions.filter(s=>entries.get(lifecycleKey(s.target))?.operation==='session.resume')
  const pending=[...sessions,...resolving].some(s=>entries.get(lifecycleKey(s.target))?.failure)
  if(!sessions.length&&!resolving.length&&!show)return null
  function close(){
    setShow(false)
    requestAnimationFrame(()=>trigger.current?.focus())
  }
  return <>
    <IconButton icon={pending?"alert":"archive"} data-activity-resume data-pending={pending||undefined} ref={trigger} aria-haspopup="dialog"
      title={pending?t('lifecyclePending',title):t('endedSessions')} label={t(pending?'lifecyclePending':'endedSessionsInActivity',title)} disabled={!connected} onClick={()=>setShow(true)}/>
    {show&&createPortal(<ResumeSession sessions={sessions} resolving={resolving} activityTitle={title} connected={connected}
      close={close} open={target=>{setShow(false);open(target)}}/>,document.body)}
  </>
}

function ResumeSession({sessions,resolving,open,close,activityTitle,connected}:{
  sessions:Session[];resolving:Session[];open:(target:Target)=>void;close:()=>void;activityTitle:string;connected:boolean
}){
  const entries=useSyncExternalStore(lifecycle.subscribe,lifecycle.get,lifecycle.get)
  const active=useRef(false)
  const list=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{active.current=true;return ()=>{active.current=false}},[])
  const all=[...sessions,...resolving]
  const busy=all.some(s=>entries.get(lifecycleKey(s.target))?.busy)
  async function resume(target:Target,verify=false){
    const confirmed=await lifecycle.run(target,'session.resume',verify)
    if(active.current&&confirmed)open(target)
  }
  function restore(){
    requestAnimationFrame(()=>list.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus())
  }
  return <Dialog label={t('endedSessions')} onClose={close}>
    <h2>{t('endedSessions')}</h2>
    <p>{activityTitle}</p>
    {sessions.length?<div className="picker-items" ref={list}>{sessions.map(s=>
      <Button key={s.key} disabled={!connected||busy||entries.has(lifecycleKey(s.target))} onClick={()=>void resume(s.target)}>
        <span>{s.title}</span><small>{t('sessionEndedAdjective')}</small>
      </Button>)}</div>:!resolving.length&&<p>{t('noOtherSessionsInThisActivity')}</p>}
    {all.map(session=>{
      const {target}=session
      const attempt=entries.get(lifecycleKey(target))
      if(!attempt?.failure)return null
      const {operation,failure}=attempt
      function recover(){
        if(failure.issue.outcome!=='unknown'){lifecycle.review(target);restore();return}
        if(operation==='session.resume')void resume(target,true)
        else void lifecycle.run(target,operation,true).then(ok=>{if(ok)restore()})
      }
      return <div key={session.key}>
        <strong>{session.title}</strong>
        <LifecycleIssue {...failure.issue} operation={operation} issue={failure.issue} recover={recover} busy={busy||!connected}/>
      </div>
    })}
    <DialogFooter><Button onClick={close}>{t('cancel')}</Button></DialogFooter>
  </Dialog>
}

type DecisionState={id:string;draft?:string;busy?:boolean;request?:Command;issue?:ActionReport;closed?:boolean}
const decisions=new Map<string,DecisionState>()
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}

export function TitleSuggestion({session,connected}:{session:Session;connected:boolean}){
  const key=JSON.stringify([session.key,session.target.conversationId])
  const state=useSyncExternalStore(subscribe,()=>decisions.get(key),()=>undefined)
  const {titleOffer:offer}=session
  const current=state?.id===offer?.id?state:undefined
  const editing=current?.draft!==undefined
  const issue=state?.issue
  const busy=!!state?.busy
  const blocked=busy||!!issue||!connected
  const input=useRef<HTMLInputElement>(null)
  const card=useRef<HTMLElement>(null)
  const decisionNotice=useRef<HTMLDivElement>(null)
  const [details,show]=useState(false)
  const [announcement,announce]=useState('')
  function publish(next?:DecisionState){
    if(next)decisions.set(key,next)
    else decisions.delete(key)
    for(const listener of listeners)listener()
  }
  function focusEditor(){
    requestAnimationFrame(()=>{
      if(input.current){input.current.focus();input.current.select()}
      else card.current?.querySelector<HTMLButtonElement>('.request-actions button')?.focus()
    })
  }
  function cancelEdit(){
    publish()
    focusEditor()
  }
  async function run(request:Command,previous?:ActionReport){
    if(busy||!connected)return
    const {offerId,decision}=request.payload
    const next={id:String(offerId),draft:current?.draft,request}
    publish({...next,busy:true,issue:previous})
    const failure=await resolveTitleDecision(req=>window.mirai!.command(req),request,locale(),previous)
    const restore=card.current&&(card.current.contains(document.activeElement)||document.activeElement===document.body)
    if(failure){
      publish({...next,issue:failure})
      if(restore)requestAnimationFrame(()=>decisionNotice.current?.querySelector('button')?.focus())
      return
    }
    publish({id:next.id,closed:true})
    announce(decision==='dismiss'?t('suggestionDismissed'):decision==='edit'?t('titleSaved'):t('titleAccepted'))
    if(restore)document.getElementById(composerFieldId(session.key))?.focus()
  }
  function decide(decision:TitleDecision,title?:string){
    if(!offer||blocked)return
    void run(command('session.decideTitle',session.target,{offerId:offer.id,decision,...title!==undefined&&{title}}))
  }
  function recover(){
    if(!state?.request||!issue||busy)return
    if(issue.outcome==='unknown'){void run(state.request,issue);return}
    if(issue.outcome==='changed'||!current){
      publish({id:state.id,closed:true})
      document.getElementById(composerFieldId(session.key))?.focus()
      return
    }
    publish({id:state.id,draft:state.draft})
    focusEditor()
  }
  const visible=(offer&&!current?.closed||issue)&&!session.ended&&!session.pendingRequests.length
  return <>
    <h1 className="sr-only">{session.title}</h1>
    <span className="sr-only" role="status">{announcement}</span>
    {visible&&<div className="pending-dock">
      <section ref={card} className="request-card question pending title-suggestion" aria-label={t('titleSuggestion')}>
        <header className="request-header">{t('titleSuggestion')}</header>
        {editing?<form className="title-name-form" onKeyDown={event=>{
          if(event.key==='Escape'&&!busy&&!issue){event.preventDefault();event.stopPropagation();cancelEdit()}
        }} onSubmit={event=>{event.preventDefault();if(current.draft?.trim())decide('edit',current.draft)}}>
          <label>{t('sessionName')} <Input wrapped ref={input} value={current.draft} onChange={event=>publish({id:current.id,draft:event.target.value})}
            required readOnly={blocked}/></label>
          <div className="request-actions">
            <Button variant="primary" type="submit" disabled={blocked||!current.draft?.trim()}>{t('save')}</Button>
            <Button variant="ghost" disabled={busy||!!issue} onClick={cancelEdit}>{t('cancel')}</Button>
          </div>
        </form>:offer&&<>
          <div className="request-options">
            {offer.names.map(name=><Button key={name} variant="option" size="md" disabled={blocked}
              onClick={()=>decide('accept',name)}>{name}</Button>)}
          </div>
          <div className="request-actions">
            <Button variant="ghost" disabled={blocked} onClick={()=>{publish({id:offer.id,draft:offer.names[0]});focusEditor()}}>{t('setAnotherName')}</Button>
            <Button variant="ghost" disabled={blocked} onClick={()=>decide('dismiss')}>{t('dismiss')}</Button>
          </div>
        </>}
        {issue&&<Recovery source={session.title}><div ref={decisionNotice} className="title-decision-issue" data-outcome={issue.outcome}>
          <Notice tone="warn" actions={<>
            <Button size="sm" aria-disabled={busy||!connected} onClick={recover}>{t(issue.outcome==='unknown'?'creationCheck':issue.outcome==='changed'||!current?'tabAccept':'titleDecisionReview')}</Button>
            <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
          </>}>
            <p role="status">{t(issue.outcome==='unknown'?'titleDecisionUnknown':issue.outcome==='changed'||!current?'titleDecisionChanged':'titleDecisionRejected')}</p>
          </Notice>
          {details&&<Details issue={issue} close={()=>show(false)}/>}
        </div></Recovery>}
      </section>
    </div>}
  </>
}
