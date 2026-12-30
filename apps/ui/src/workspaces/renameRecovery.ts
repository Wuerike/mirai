import {appError,command,isTarget,type Command,type Data,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'

type Send=(request:Command)=>Promise<Data>
export type RenameResult={saved:true}|{issue:ActionReport;current?:string}
export async function titleCall(send:Send,request:Command){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([send(request),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),30000)
    })])
  }finally{clearTimeout(timer)}
}

export function sameSession(value:unknown,target:Target){
  return isTarget(value)&&value.environmentId===target.environmentId&&value.workspaceId===target.workspaceId&&
    !!value.sessionId&&value.sessionId===target.sessionId&&value.conversationId===target.conversationId
}

function terminalName(reply:Data,request:Command){
  const {target,name}=reply
  if(!isTarget(target)||target.environmentId!==request.target.environmentId||target.workspaceId!==request.target.workspaceId||
    reply.id!==request.payload.id||typeof name!=='string'||!name.trim())throw appError('invalidResponse')
  return name
}

export async function resolveRename(send:Send,request:Command,previous?:ActionReport):Promise<RenameResult>{
  const session=request.action==='session.rename',terminal=request.action==='terminal.rename'
  const title=terminal?request.payload.name:request.payload.title
  const previousTitle=terminal?request.payload.previousName:request.payload.previousTitle
  const operation=session?'session.rename':terminal?'terminal.rename':'workspace.rename'
  const lookup=session?'session.name':terminal?'terminal.list':'workspace.name'
  const issue:ActionReport={intent:session||terminal?'sidebarRename':'activityRename',operation,cause:previous?.cause??'unknown',outcome:'unknown',
    attempts:previous?.attempts.slice(-7)??[]}
  if(!previous){
    try{
      const reply=await titleCall(send,request)
      if(session?sameSession(reply.target,request.target):terminal?terminalName(reply,request)===title:reply.title===title)return {saved:true}
      throw appError('invalidResponse')
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation,result:'failed'})
    }
  }
  try{
    const reply=await titleCall(send,command(lookup,request.target,session?{language:request.payload.language}:{}))
    let current=reply.title
    if(terminal){
      if(!Array.isArray(reply.terminals))throw appError('invalidResponse')
      const matches=reply.terminals.filter(item=>item?.id===request.payload.id)
      if(!matches.length)throw appError('terminalUnavailableForThisTarget')
      if(matches.length!==1)throw appError('invalidResponse')
      current=terminalName(matches[0],request)
    }
    if(typeof current!=='string'||!current.trim())throw appError('invalidResponse')
    if(current===title&&(!session||title!==previousTitle))return {saved:true}
    issue.outcome=current===previousTitle?'unchanged':'changed'
    issue.attempts.push({operation:lookup,result:'ok'})
    return {issue,current}
  }catch(error){
    issue.attempts.push({operation:lookup,result:'failed'})
    issue.cause=classify(error)
    return {issue}
  }
}
