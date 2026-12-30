import {appError,command,isTarget,type Command,type Data,type Target,type WorkspaceTab} from '@mirai/contracts'
import {useContext,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {SessionDefaultsContext} from '../sessions/defaults'
import {t} from '../settings/text'
import {titleCall} from '../workspaces/renameRecovery'
import {classify,type ActionReport} from './tabRecovery'

type Kind='session'|'terminal'
type Failure={request:Command;issue:ActionReport;sidebar?:boolean|'explorer'}
const pending=new Map<string,Failure>()
const retries=new Map<string,Command>()
const creating=new Set<string>()
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}

function key(kind:Kind,target:Target){
  return JSON.stringify([kind,target.environmentId,target.workspaceId,target.projectId,target.worktreeId,target.sessionId])
}

export function creationMessage({intent,cause,outcome}:ActionReport){
  const session=intent==='createSession'
  if(outcome==='unknown')return t(session?'newSessionUnknown':'newTerminalUnknown')
  if(outcome==='unavailable')return t(session?'newTabSessionClosed':'newTabTerminalClosed')
  if(!session&&cause==='theTerminalIsStillRunning')return t('terminalCreateRunning')
  const impact=t(session?'newSessionNotCreated':'newTerminalNotCreated')
  function guidance(){
    switch(cause){
      case 'activityArchived':return t('newTabArchived')
      case 'activityFolderUnavailable':case 'EACCES':case 'ENOENT':return t('newTabFolder')
      case 'activityUnavailable':case 'unknownActivity':return t('newTabActivity')
      case 'checkoutUnavailableInThisActivity':case 'checkoutUnavailable':return t('newTabCheckout')
      case 'chooseThisAccessModeWhenCreatingTheSession':case 'invalidAccessMode':return t('newTabAccess')
      case 'invalidTerminalAction':return t('terminalActionReview')
      case 'invalidAgent':return t('newTabAgent')
      case 'newIndependentSessionsStartAtTheActivityRoot':return t('newTabRoot')
      case 'sessionUnavailable':return t('newTabOrigin')
      case 'invalidModel':return t('newTabModel')
      case 'invalidEffort':return t('newTabEffort')
      case 'ENOSPC':return t('tabDiskFull')
      default:return t('newTabAgain')
    }
  }
  return impact+' '+guidance()
}

function created(kind:Kind,record:Data,origin:Target):WorkspaceTab{
  const {target,id,name,path}=record
  if(!isTarget(target)||target.environmentId!==origin.environmentId||target.workspaceId!==origin.workspaceId)throw appError('invalidTabSelection')
  if(kind==='session'){
    if(!target.sessionId||!target.conversationId||target.projectId||target.worktreeId)throw appError('invalidTabSelection')
    return {kind,target}
  }
  if(target.projectId!==origin.projectId||target.worktreeId!==origin.worktreeId||target.sessionId!==origin.sessionId||
    typeof id!=='string'||!id||typeof name!=='string'||!name.trim()||typeof path!=='string'||!path)throw appError('invalidTabSelection')
  return {kind,target,terminalId:id,name,path}
}

async function resolve(kind:Kind,request:Command,verify?:Failure):Promise<WorkspaceTab|Failure>{
  const operation=kind==='session'?'session.create':'terminal.create'
  const issue:ActionReport={intent:kind==='session'?'createSession':'createTerminal',operation,
    attempts:[...verify?.issue.attempts.slice(-7)??[]],cause:verify?.issue.cause??'unknown',outcome:'unknown'}
  const send=(cmd:Command)=>titleCall(input=>window.mirai!.command(input),cmd)
  if(!verify){
    try{return created(kind,await send(request),request.target)}
    catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation,result:'failed'})
    }
  }
  try{
    const {action,operationId,payload}=request
    const {status,result}=await send(command('tabs.created',request.target,{action,operationId,payload}))
    if(status==='created')return created(kind,result as Data,request.target)
    if(status!=='missing' && status!=='closed')throw appError('invalidOperation')
    issue.attempts.push({operation:'tabs.created',result:'ok'})
    issue.outcome=status==='closed'?'unavailable':'unchanged'
  }catch{issue.attempts.push({operation:'tabs.created',result:'failed'})}
  return {request,issue}
}

// A lost reply survives closing the popup or switching activities. Both entry
// points must verify the same request before they can create another resource.
export function useTabCreation(activity:Target,resource:Target,open:(tab:WorkspaceTab)=>void,sidebar:boolean|'explorer'=false){
  const {accessMode,provider,model,effort}=useContext(SessionDefaultsContext)
  const [failure,setFailure]=useState<Failure>()
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const sessionKey=key('session',activity),terminalKey=key('terminal',resource)
  const current=useRef(false)
  useLayoutEffect(()=>{
    current.current=true
    return ()=>{current.current=false}
  },[])
  const restored=useSyncExternalStore(subscribe,()=>{
    if(!sidebar)return
    const session=pending.get(sessionKey),terminal=pending.get(terminalKey)
    if(sidebar==='explorer')return terminal?.sidebar==='explorer'?terminal:undefined
    return session?.sidebar===true?session:terminal?.sidebar===true?terminal:undefined
  },()=>undefined)
  const kind=failure?.issue.intent==='createSession'?'session':'terminal'
  const selected=kind==='session'?sessionKey:terminalKey
  const outstanding=useSyncExternalStore(subscribe,()=>pending.get(selected))
  const active=failure && selected===key(kind,failure.request.target)
    ?failure.issue.outcome==='unknown'?outstanding:failure
    :undefined
  const issue=restored?.issue??active?.issue
  function refresh(){
    setFailure(pending.get(sessionKey)??pending.get(terminalKey))
  }
  async function create(kind:Kind){
    const id=kind==='session'?sessionKey:terminalKey
    if(lock.current || creating.has(id))return
    const verify=pending.get(id)
    if(issue?.outcome==='unknown' && (restored??active)!==verify){refresh();return}
    const previous=retries.get(id)
    const fresh=kind==='session'
      ?command('session.create',activity,{accessMode,provider,...model&&{model},...effort&&{effort}})
      :command('terminal.create',resource)
    // A request can still be in transit when a lookup first reports no receipt.
    const request=verify?.request ?? (previous && JSON.stringify(previous.payload)===JSON.stringify(fresh.payload)?previous:fresh)
    lock.current=true
    creating.add(id)
    setBusy(true)
    try{
      const result=await resolve(kind,request,verify)
      if('issue' in result && result.issue.outcome==='unknown')pending.set(id,{...result,sidebar:sidebar||verify?.sidebar})
      else pending.delete(id)
      if('issue' in result && result.issue.outcome==='unchanged')retries.set(id,request)
      else retries.delete(id)
      for(const listener of listeners)listener()
      if(!current.current)return
      setFailure('issue' in result?result:undefined)
      if('kind' in result)open(result)
    }finally{
      lock.current=false
      creating.delete(id)
      setBusy(false)
    }
  }
  // Opening New tab also reads the sidebar receipt. Keep the action locked
  // there, but let the activity that owns the receipt show the only notice.
  const reportedByActivity=!sidebar&&active?.sidebar===true
  return {create,busy,issue,reportedByActivity,refresh,verify:()=>create(issue?.intent==='createSession'?'session':'terminal')}
}
