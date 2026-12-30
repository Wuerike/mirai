import {appError,command,isRecord,isTarget,type Command,type Data,type Target,type WorkspaceTab} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {titleCall} from '../workspaces/renameRecovery'

type Send=(request:Command)=>Promise<Data>
type Operation='terminal.languages'|'terminal.create'|'clipboard.writeText'|'markdown.math'|'markdown.html'|'markdown.diagram'
export type BlockIntent='review'|'execute'
export function blockFailure(operation:Operation,cause:string,prior?:ActionReport):ActionReport{
  return {intent:'chatBlock',operation,cause,outcome:'unavailable',
    attempts:[...prior?.attempts.slice(-7)??[],{operation,result:'failed'}]}
}
export const shellLabel=(value:string)=>/^(?:bash|sh|zsh|dash|ksh|fish|shell|console|cmd|powershell|pwsh)(?:\.exe)?$/i.test(value)
export function checkedLanguages(data:Data){
  const {languages}=data
  if(!Array.isArray(languages)||!languages.length||languages.some(language=>typeof language!=='string'||
    !language.trim()||language.trim()!==language||/[\0\r\n]/.test(language)))throw appError('invalidResponse')
  return [...new Set<string>(languages.map(language=>language.toLowerCase()))]
}
function checkedTab(record:unknown,origin:Target):WorkspaceTab&{kind:'terminal'}{
  if(!isRecord(record)||!isTarget(record.target)||record.target.environmentId!==origin.environmentId||
    record.target.workspaceId!==origin.workspaceId||record.target.sessionId!==origin.sessionId||
    record.target.conversationId!==origin.conversationId||record.target.worktreeId!==origin.worktreeId||
    record.target.projectId!==origin.projectId||typeof record.id!=='string'||!record.id||
    typeof record.path!=='string'||!record.path||typeof record.name!=='string'||!record.name.trim())throw appError('invalidResponse')
  return {kind:'terminal',target:record.target,terminalId:record.id,path:record.path,name:record.name}
}

type State={issue?:ActionReport;busy?:boolean;intent?:BlockIntent}
export function blockTerminal(target:Target,send:Send){
  let state:State={}
  let pending:Command|undefined
  let retry:Command|undefined
  const listeners=new Set<()=>void>()
  function publish(next:State){
    state=next
    for(const notify of listeners)notify()
  }
  function finish(issue:ActionReport,outcome:ActionReport['outcome']){
    if(outcome!=='unknown')pending=undefined
    publish({issue:{...issue,outcome},intent:state.intent})
  }
  async function verifyReceipt(request:Command,issue:ActionReport){
    const {operationId,action,payload}=request
    const attempts=issue.attempts.slice(-7)
    let operation:'tabs.created'|'terminal.status'='tabs.created'
    try{
      const {status,result}=await titleCall(send,command(operation,target,{operationId,action,payload}))
      if(status==='missing'||status==='closed'){
        attempts.push({operation,result:'ok'})
        if(status==='missing')retry=request
        finish({...issue,attempts},status==='missing'?'unchanged':'unavailable')
        return
      }
      if(status!=='created')throw appError('invalidResponse')
      const tab=checkedTab(result,target)
      attempts.push({operation,result:'ok'})
      operation='terminal.status'
      const reply=await titleCall(send,command(operation,target,{id:tab.terminalId,operationId}))
      if(!['running','closing','ended'].some(value=>value===reply.status)||typeof reply.reviewPending!=='boolean'||
        reply.accepted!==undefined&&typeof reply.accepted!=='boolean')throw appError('invalidResponse')
      attempts.push({operation,result:'ok'})
      if(reply.status!=='running'||!(state.intent==='review'?reply.reviewPending:reply.accepted===true)){
        finish({...issue,attempts},'unavailable')
        return
      }
      pending=undefined
      publish({})
      return tab
    }catch{
      attempts.push({operation,result:'failed'})
      finish({...issue,attempts},'unknown')
    }
  }
  async function start(content:string,intent:BlockIntent){
    if(state.busy||state.issue||!content.trim())return
    const request=retry?.payload.command===content&&retry.payload.intent===intent?retry:command('terminal.create',target,{command:content,intent})
    retry=undefined
    pending=request
    publish({busy:true,intent})
    try{
      const tab=checkedTab(await titleCall(send,request),target)
      pending=undefined
      publish({})
      return tab
    }catch(error){
      return verifyReceipt(request,blockFailure('terminal.create',classify(error)))
    }
  }
  async function recover(){
    if(state.busy||!state.issue)return
    if(!pending){publish({});return}
    const {issue}=state
    publish({...state,busy:true})
    return verifyReceipt(pending,issue)
  }
  return {get:()=>state,start,recover,subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}}}
}
