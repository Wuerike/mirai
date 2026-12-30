import {useId,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {command,type Command,type Target} from '@mirai/contracts'
import {Button,Input,IconButton,Notice,Recovery} from '../ui'
import {t} from '../settings/text'
import {locale} from '../settings/locale'
import {Details} from '../tabs/TabRecoveryNotice'
import type {ActionReport} from '../tabs/tabRecovery'
import {resolveRename} from './renameRecovery'

function guidance(outcome:ActionReport['outcome'],cause:string){
  if(cause==='terminalClosed'||cause==='terminalUnavailableForThisTarget')return 'renameTerminalGone'
  if(cause==='sessionEnded'||cause==='invalidConversationTarget'||cause==='sessionUnavailable')return 'renameSessionGone'
  if(cause==='activityArchived')return 'renameArchived'
  if(outcome==='changed')return 'activityNameChanged'
  if(cause==='activityUnavailable'||cause==='unknownActivity'||cause==='theActivityForThisOperationWasDeleted')return 'activityNameUnavailable'
  if(outcome==='unknown')return 'activityNameUnknown'
  if(cause==='invalidTerminalName')return 'renameTerminalInvalid'
  if(cause==='invalidTitle'||cause==='invalidName')return 'activityNameInvalid'
  return 'activityNameUnchanged'
}

export function ActivityRenameIssue({outcome,cause,current,recover,busy,issue,session=false,terminal=false}:{
  session?:boolean;terminal?:boolean;outcome:ActionReport['outcome'];cause:string;current?:string;recover:()=>void;busy?:boolean;issue?:ActionReport
}){
  const [details,show]=useState(false)
  const operation=session?'session.rename':terminal?'terminal.rename':'workspace.rename'
  const report:ActionReport=issue??{intent:session||terminal?'sidebarRename':'activityRename',operation,cause,outcome,
    attempts:[{operation,result:'failed'},{operation:session?'session.name':terminal?'terminal.list':'workspace.name',result:outcome==='unknown'?'failed':'ok'}]}
  return <div className={session||terminal?"session-rename-issue":"activity-rename-issue"} data-outcome={outcome}>
    <Notice tone="warn" actions={<>
      <Button size="sm" aria-disabled={busy} aria-busy={busy} onClick={()=>{if(!busy)recover()}}>
        {t(busy?'loading':outcome==='unknown'?'creationCheck':'activityNameReview')}
      </Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status" aria-atomic="true">{t(guidance(outcome,cause))}{outcome==='changed'&&current&&<> <bdi>{current}</bdi></>}</p>
    </Notice>
    {details&&<Details issue={report} close={()=>show(false)}/>}
  </div>
}

type Failure={issue:ActionReport;current?:string;request:Command}
type Edit={draft:string;base:string;restore:string;failure?:Failure;busy?:boolean}
const edits=new Map<string,Edit>()
const listeners=new Set<()=>void>()
function subscribe(fn:()=>void){
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}
export function useActivityEdit(target?:Target,terminalId?:string){
  const key=JSON.stringify([target?.environmentId,target?.workspaceId,target?.sessionId,target?.conversationId,terminalId])
  const edit=useSyncExternalStore(subscribe,()=>edits.get(key),()=>undefined)
  function update(next?:Edit){
    if(next)edits.set(key,next)
    else edits.delete(key)
    for(const notify of listeners)notify()
  }
  return {edit,update}
}

export function ActivityRename({target,terminalId,edit,update,disabled,focus,finish}:{
  target:Target;terminalId?:string;edit:Edit;update:(next?:Edit)=>void;disabled?:boolean;focus:boolean;finish:(restore:boolean)=>void
}){
  const {draft,base,failure,busy}=edit
  const session=!terminalId&&!!target.sessionId
  const input=useRef<HTMLInputElement>(null)
  const form=useRef<HTMLFormElement>(null)
  const feedback=useRef<HTMLDivElement>(null)
  const description=useId()
  const invalid=(session||!!terminalId)&&!draft.trim()
  const focusIssue=useRef(false)
  useLayoutEffect(()=>{
    if(focus){input.current?.focus();input.current?.select()}
  },[focus])
  useLayoutEffect(()=>{
    if(failure&&focusIssue.current)feedback.current?.querySelector('button')?.focus({preventScroll:true})
    focusIssue.current=false
  },[failure])
  async function run(request:Command,previous?:ActionReport){
    update({...edit,busy:true})
    const result=await resolveRename(req=>window.mirai!.command(req),request,previous)
    const restore=!!form.current&&(form.current.contains(document.activeElement)||feedback.current?.contains(document.activeElement)||document.activeElement===document.body)
    if('saved' in result)finish(restore)
    else{
      focusIssue.current=restore
      update({...edit,busy:false,failure:{...result,request}})
    }
  }
  function recover(){
    if(!failure||busy)return
    if(failure.issue.outcome==='unknown'){void run(failure.request,failure.issue);return}
    update({draft,base:failure.current??base,restore:edit.restore})
    requestAnimationFrame(()=>{input.current?.focus();input.current?.select()})
  }
  const blocked=busy||disabled||!!failure||!draft.trim()
  return <form ref={form} className="session-rename" data-density="compact" onSubmit={event=>{
    event.preventDefault()
    if(blocked)return
    if(terminalId)void run(command('terminal.rename',target,{id:terminalId,name:draft.trim(),previousName:base}))
    else void run(command(session?'session.rename':'workspace.rename',target,{title:draft.trim(),previousTitle:base,...session&&{language:locale()}}))
  }} onKeyDown={event=>{
    if(event.key==='Escape'&&!busy&&!event.defaultPrevented&&event.currentTarget.contains(event.target as Node)){
      event.preventDefault()
      finish(true)
    }
  }}>
    <Input ref={input} aria-label={t(session?'sessionName':terminalId?'terminalName':'newTitle')} required value={draft} autoComplete="off" spellCheck={false}
      aria-invalid={invalid||undefined} aria-describedby={failure||invalid?description:undefined} readOnly={busy||!!failure} onChange={event=>update({...edit,draft:event.target.value})}/>
    <IconButton icon="check" type="submit" disabled={blocked} label={t('saveName')} title={t('saveName')}/>
    <IconButton icon="close" disabled={busy} onClick={()=>finish(true)} label={t('cancel')} title={t('cancel')}/>
    {(failure||invalid)&&<Recovery source={base}>
      <div ref={feedback} id={description}>
        {failure?<ActivityRenameIssue session={session} terminal={!!terminalId} {...failure.issue} current={failure.current}
          issue={failure.issue} busy={busy} recover={recover}/>:
          <Notice tone="error" role="alert">{t(session?'renameSessionInvalid':'renameTerminalInvalid')}</Notice>}
      </div>
    </Recovery>}
  </form>
}
