import {command,type Target} from '@mirai/contracts'
import {classify,type ActionReport,type WindowOperation} from './tabs/tabRecovery'

type Retry=()=>void|Promise<void>
export type WindowIssue=ActionReport & {operation:WindowOperation;id:number;retry?:Retry}
let issues:WindowIssue[]=[]
let sequence=0
const listeners=new Set<()=>void>()
const latest=new Map<WindowOperation,number>()

export const windowIssues=()=>issues
export function subscribeWindowIssues(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}

function replace(operation:WindowOperation,item?:WindowIssue){
  const remaining=issues.filter(issue=>issue.operation!==operation)
  if(!item && remaining.length===issues.length)return
  issues=item?[...remaining,item]:remaining
  for(const listener of listeners)listener()
}

export function clearWindowIssue(operation:WindowOperation){
  latest.delete(operation)
  replace(operation)
}

export function reportWindow(operation:WindowOperation,error:unknown,retry?:Retry){
  const previous=issues.find(issue=>issue.operation===operation)
  const cause=classify(error)
  const attempts:ActionReport['attempts']=[...previous?.attempts??[],{operation,result:'failed'}]
  replace(operation,{intent:'windowAction',operation,id:++sequence,cause,attempts,
    outcome:operation==='mirai:runMenuCommand'?'unknown':'unchanged',retry:cause==='unknownWindow'?undefined:retry})
}

// Only idempotent updates get a retry. Native commands such as Paste are never replayed.
export async function windowAction(operation:WindowOperation,run:Retry){
  const id=++sequence
  latest.set(operation,id)
  try{
    await run()
    if(latest.get(operation)===id)clearWindowIssue(operation)
  }catch(error){
    if(latest.get(operation)===id)reportWindow(operation,error,operation==='mirai:runMenuCommand'?undefined:run)
  }
}

export async function retryWindowIssue(issue:WindowIssue){
  if(!issue.retry || !issues.includes(issue))return
  if(issue.operation==='navigation.select')return issue.retry()
  await windowAction(issue.operation,issue.retry)
}

let navigation=Promise.resolve()
let generation=0
export function saveNavigation({environmentId,workspaceId}:Target){
  const current=++generation
  const target={environmentId,workspaceId}
  const operation='navigation.select'
  const attempts:ActionReport['attempts']=[]
  clearWindowIssue(operation)
  async function save(){
    if(current!==generation)return
    try{
      await window.mirai!.command(command(operation,target))
      if(current===generation)clearWindowIssue(operation)
    }catch(error){
      attempts.push({operation,result:'failed'})
      await verify(classify(error))
    }
  }
  async function verify(cause:string){
    if(current!==generation)return
    let confirmed=false
    try{
      const result=await window.mirai!.command(command('navigation.read',target))
      attempts.push({operation:'navigation.read',result:'ok'})
      if(current!==generation)return
      if(result.workspaceId===workspaceId){clearWindowIssue(operation);return}
      confirmed=true
    }catch{attempts.push({operation:'navigation.read',result:'failed'})}
    if(current!==generation)return
    const repeat=()=>{navigation=navigation.then(save);return navigation}
    const retry=confirmed?cause==='unknownActivity'||cause==='unknownWindow'?undefined:repeat:()=>verify(cause)
    replace(operation,{intent:'windowAction',operation,id:++sequence,cause,attempts:[...attempts],
      outcome:confirmed?'unchanged':'unknown',retry})
  }
  // Order writes even if the user switches activities before the first reply.
  navigation=navigation.then(save)
  return navigation
}
