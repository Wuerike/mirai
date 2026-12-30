import { appError,command,tabKey,type WorkspaceTab,type TextKey } from '@mirai/contracts'
import { useId,useLayoutEffect,useRef,useState,type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../settings/text'
import { locale } from '../settings/locale'
import { Button,IconButton,Input,Notice } from '../ui'
import { Details } from './TabRecoveryNotice'
import { classify,type ActionReport } from './tabRecovery'
import { readTabView,writeTabView } from './tabViewState'

type NamedTab=Extract<WorkspaceTab,{kind:'session'|'terminal'}>
type RenameState={draft:string;original:string;issue?:ActionReport}
const unavailable=new Set(['terminalUnavailableForThisTarget','terminalClosed','sessionUnavailable','invalidConversationTarget','sessionEnded','activityArchived'])

function guidance({cause,outcome}:ActionReport):TextKey{
  if(outcome==='unknown')return 'renameUncertain'
  if(outcome==='changed')return 'renameDifferent'
  if(cause==='invalidName')return 'renameSessionInvalid'
  if(cause==='invalidTerminalName')return 'renameTerminalInvalid'
  if(cause==='activityArchived')return 'renameArchived'
  if(cause==='terminalUnavailableForThisTarget'||cause==='terminalClosed')return 'renameTerminalGone'
  if(unavailable.has(cause))return 'renameSessionGone'
  return 'renameRejected'
}

async function currentName(tab:NamedTab){
  if(!window.mirai)throw appError('serviceDisconnected')
  if(tab.kind==='session'){
    const {title}=await window.mirai.command(command('session.name',tab.target,{language:locale()}))
    if(typeof title!=='string')throw appError('sessionUnavailable')
    return title
  }
  const {terminals}=await window.mirai.command(command('terminal.list',tab.target))
  const item=(terminals as {id:string;name:string}[]).find(item=>item.id===tab.terminalId)
  if(!item)throw appError('terminalUnavailableForThisTarget')
  return item.name
}

export function TabNameEditor({tab,name,disabled,host,finish}:{
  tab:NamedTab;name:string;disabled:boolean;host:RefObject<HTMLDivElement|null>;finish:()=>void
}){
  const key=tabKey(tab),terminal=tab.kind==='terminal'
  const [state,setState]=useState<RenameState>(()=>readTabView<RenameState>(key,'rename') ?? {draft:name,original:name})
  const {draft,issue,original}=state
  const [busy,setBusy]=useState(false)
  const [details,show]=useState(false)
  const field=useRef<HTMLInputElement>(null),active=useRef(true),lock=useRef(false)
  const description=useId()
  const verify=issue?.outcome==='unknown'
  const blocked=disabled || issue?.outcome==='unavailable' || issue?.outcome==='changed'
  useLayoutEffect(()=>{
    active.current=true
    field.current?.focus()
    field.current?.select()
    return ()=>{active.current=false}
  },[])
  const notice=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const container=host.current,input=field.current,box=notice.current
    if(!issue||!container||!input||!box)return
    function position(){
      const left=input!.getBoundingClientRect().left-container!.getBoundingClientRect().left
      box!.style.left=Math.max(4,Math.min(left,container!.clientWidth-box!.offsetWidth-4))+'px'
    }
    const observer=new ResizeObserver(position)
    observer.observe(container)
    container.addEventListener('scroll',position,true)
    position()
    return ()=>{observer.disconnect();container.removeEventListener('scroll',position,true)}
  },[issue,host])
  function update(value:RenameState){
    writeTabView(key,'rename',value)
    setState(value)
  }
  function done(){
    writeTabView(key,'rename',undefined)
    finish()
  }
  async function submit(){
    if(lock.current || blocked)return
    const value=draft.trim()
    const operation=terminal?'terminal.rename':'session.rename'
    const read=terminal?'terminal.list':'session.name'
    const report:ActionReport={intent:'renameTab',operation,cause:issue?.cause??'unknown',outcome:'unchanged',attempts:[...issue?.attempts??[]]}
    if(!value){
      update({...state,issue:{...report,cause:terminal?'invalidTerminalName':'invalidName'}})
      field.current?.focus()
      return
    }
    lock.current=true
    setBusy(true)
    try{
      if(!verify){
        try{
          if(!window.mirai)throw appError('serviceDisconnected')
          await window.mirai.command(command(operation,tab.target,terminal?{id:tab.terminalId,name:value}:{title:value}))
          if(active.current)done()
          return
        }catch(error){
          report.cause=classify(error)
          report.attempts.push({operation,result:'failed'})
        }
      }
      if(unavailable.has(report.cause))report.outcome='unavailable'
      else if(!['invalidName','invalidTerminalName'].includes(report.cause)){
        try{
          const current=await currentName(tab)
          report.attempts.push({operation:read,result:'ok'})
          if(current===value){if(active.current)done();return}
          if(current!==original)report.outcome='changed'
        }catch(error){
          report.attempts.push({operation:read,result:'failed'})
          const cause=classify(error)
          if(unavailable.has(cause)){report.cause=cause;report.outcome='unavailable'}
          else report.outcome='unknown'
        }
      }
      if(active.current){
        update({...state,issue:report})
        if(document.activeElement===document.body || field.current?.form?.contains(document.activeElement))field.current?.focus()
      }
    }finally{lock.current=false;setBusy(false)}
  }
  return <form className="session-rename" data-density="compact" onSubmit={event=>{event.preventDefault();void submit()}}
    onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing&&!busy&&!details){event.preventDefault();event.stopPropagation();done()}}}>
    <Input ref={field} value={draft} aria-label={t(terminal?'terminalName':'sessionName')}
      readOnly={busy||blocked||verify} aria-invalid={!!issue && ['invalidName','invalidTerminalName'].includes(issue.cause)}
      aria-describedby={issue?description:undefined} autoComplete="off" spellCheck={false}
      onChange={event=>update({draft:event.target.value,original})}/>
    <IconButton icon="check" type="submit" disabled={busy||blocked||verify} label={t('saveName')}/>
    <IconButton icon="close" disabled={busy} onClick={done} label={t('cancel')}/>
    {issue&&host.current&&createPortal(<div ref={notice} className="tab-rename-error">
      <Notice tone="error" actions={<>
        {verify&&<Button disabled={busy||disabled} onClick={()=>void submit()}>{t('checkTabName')}</Button>}
        <Button variant="ghost" onClick={()=>show(true)}>{t('tabDetails')}</Button>
      </>}>
        <span role="alert" id={description}>{t(guidance(issue))}</span>
      </Notice>
      {details&&<Details issue={issue} close={()=>show(false)}/>}
    </div>,host.current)}
  </form>
}
