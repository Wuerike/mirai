import {appError,command,isTarget,type Command,type Data,type Target} from '@mirai/contracts'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {titleCall} from '../workspaces/renameRecovery'

export interface TerminalRecord {target:Target;name:string;path:string;id:string}
type Send=(request:Command)=>Promise<Data>
type Pending={item:TerminalRecord;busy:boolean;issue?:ActionReport;outcome?:'unknown'|'unchanged'|'closing'}
type State={items:TerminalRecord[];cause?:string;busy:boolean;pending:Map<string,Pending>;ended?:TerminalRecord}

export function checkedTerminals({terminals}:Data,target:Target):TerminalRecord[]{
  if(!Array.isArray(terminals))throw appError('invalidResponse')
  const ids=new Set<string>()
  return terminals.map(item=>{
    if(!item||!isTarget(item.target)||item.target.environmentId!==target.environmentId||item.target.workspaceId!==target.workspaceId||
      (!target.workspaceId&&item.target.sessionId!==target.sessionId)||typeof item.id!=='string'||!item.id||ids.has(item.id)||
      typeof item.name!=='string'||!item.name.trim()||typeof item.path!=='string'||!item.path)throw appError('invalidResponse')
    ids.add(item.id)
    return {id:item.id,name:item.name,path:item.path,target:item.target}
  })
}

export function terminalDirectory(target:Target,send:Send){
  let state:State={items:[],busy:false,pending:new Map()}
  const listeners=new Set<()=>void>()
  let timer:ReturnType<typeof setTimeout>|undefined
  let version=0
  function publish(patch:Partial<State>){
    state={...state,...patch}
    for(const listener of listeners)listener()
  }
  async function refresh(){
    if(state.busy)return
    clearTimeout(timer)
    const token=++version
    publish({busy:true})
    try{
      const items=checkedTerminals(await titleCall(send,command('terminal.list',target)),target)
      if(version!==token)return
      publish({items,busy:false,cause:undefined})
    }catch(error){
      if(version!==token)return
      publish({busy:false,cause:classify(error)})
    }
    if(listeners.size)timer=setTimeout(()=>void refresh(),state.cause?5000:750)
  }
  function update(id:string,next?:Pending){
    const pending=new Map(state.pending)
    if(next)pending.set(id,next)
    else pending.delete(id)
    publish({pending})
  }
  async function stop(item:TerminalRecord,close:(item:TerminalRecord)=>void){
    const {id}=item
    const previous=state.pending.get(id)
    const current=previous?.item??state.items.find(row=>row.id===id)
    if(!current||previous?.busy||(!previous&&state.cause))return
    item=current
    if(previous?.outcome==='unchanged'){update(id);return}
    const issue:ActionReport={intent:'terminalClose',operation:'terminal.close',cause:previous?.issue?.cause??'unknown',
      outcome:'unknown',attempts:previous?.issue?.attempts.slice(-6)??[]}
    update(id,{...previous,item,busy:true})
    if(!previous){
      try{
        await titleCall(send,command('terminal.close',item.target,{id}))
        issue.attempts.push({operation:'terminal.close',result:'ok'})
      }catch(error){
        issue.cause=classify(error)
        issue.attempts.push({operation:'terminal.close',result:'failed'})
      }
    }
    // Closing terminals are omitted from terminal.list even before the process exits.
    let status:unknown
    try{
      for(let attempt=0;attempt<3;attempt++){
        if(attempt)await new Promise(resolve=>setTimeout(resolve,200))
        const reply=await titleCall(send,command('terminal.status',item.target,{id}))
        status=reply.status
        if(status!=='closing'&&status!=='ended'&&status!=='running')throw appError('invalidResponse')
        issue.attempts.push({operation:'terminal.status',result:'ok'})
        if(status!=='closing')break
      }
    }catch(error){
      issue.cause=classify(error)
      issue.attempts.push({operation:'terminal.status',result:'failed'})
      update(id,{item,busy:false,issue,outcome:'unknown'})
      return
    }
    if(status==='ended'){
      version++
      const pending=new Map(state.pending)
      pending.delete(id)
      publish({pending,busy:false,items:state.items.filter(row=>row.id!==id),ended:item})
      close(item)
      if(listeners.size)void refresh()
      return
    }
    if(status==='running')issue.outcome='unchanged'
    if(issue.cause==='unknown')issue.cause='theTerminalIsStillRunning'
    update(id,{item,busy:false,issue,outcome:status==='closing'?'closing':'unchanged'})
  }
  return {refresh,stop,snapshot:()=>state,subscribe(listener:()=>void){
    listeners.add(listener)
    if(listeners.size===1)void refresh()
    return ()=>{
      listeners.delete(listener)
      if(!listeners.size){
        clearTimeout(timer)
        version++
        state={...state,busy:false}
      }
    }
  }}
}
