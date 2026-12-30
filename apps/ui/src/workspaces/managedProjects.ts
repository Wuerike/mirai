import {appError,command,isMessage,type Command,type Data,type Target} from '@mirai/contracts'
import type {Project,Selection} from '../projects/Catalog'
import {branchRejection} from '../projects/projectBranches'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import type {WorkspaceProject} from '../worktrees/ProjectRow'

type Send=(request:Command)=>Promise<Data>
type Snapshot={
  projects?:WorkspaceProject[];selection:Selection[];busy:boolean;issue?:ActionReport
  rejections?:ReturnType<typeof branchRejection>
}
type Mutation={request:Command;before:string[];selection?:Selection[];order?:string[];report:ActionReport;rejections?:Snapshot['rejections']}
const read='workspace.projects'
const add='workspace.addProjects'
const reorder='workspace.reorderProjects'

export function checkedProjects(value:unknown):WorkspaceProject[]{
  if(!Array.isArray(value))throw appError('invalidResponse')
  const ids=new Set<string>(),trees=new Set<string>()
  for(const item of value){
    if(!item||![item.projectId,item.name,item.reference].every(v=>typeof v==='string'&&v.trim())||
      (item.state!=='pending'&&(typeof item.worktreeId!=='string'||!item.worktreeId.trim()))||
      !['pending','Recolhida','Preparando','AguardaEscolha','Pronta','Falhou'].includes(item.state)||
      ids.has(item.projectId)||item.worktreeId&&trees.has(item.worktreeId)||
      item.path!=null&&typeof item.path!=='string'||item.localCommit!=null&&typeof item.localCommit!=='string'||
      item.issue!=null&&!isMessage(item.issue))throw appError('invalidResponse')
    ids.add(item.projectId)
    if(item.worktreeId)trees.add(item.worktreeId)
  }
  return value
}

async function timed(send:Send,request:Command){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([send(request),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(),{code:'ETIMEDOUT'})),40000)
    })])
  }finally{clearTimeout(timer)}
}

function outcome(intent:Mutation,projects:WorkspaceProject[]){
  const ids=projects.map(p=>p.projectId)
  if(intent.order&&JSON.stringify(ids)===JSON.stringify(intent.order))return 'confirmed'
  if(intent.selection?.every(row=>projects.some(p=>p.projectId===row.projectId&&p.reference===row.reference)))return 'confirmed'
  return JSON.stringify(ids)===JSON.stringify(intent.before)?'unchanged':'changed'
}

export function projectManager(target:Target,send:Send){
  let value:Snapshot={selection:[],busy:false}
  let revision=0,generation=0,writing=false
  let mutation:Mutation|undefined
  let retry:Command|undefined
  const listeners=new Set<()=>void>()
  function publish(next:Snapshot){
    value=next
    for(const notify of listeners)notify()
  }
  async function refresh(nextRevision=revision){
    revision=nextRevision
    if(writing)return
    const current=++generation
    const previous=mutation?.report??value.issue
    const attempts=previous?.attempts.slice(-7)??[]
    publish({...value,busy:true})
    let projects:WorkspaceProject[]
    try{
      const reply=await timed(send,command(read,target,{revision}))
      projects=checkedProjects(reply.projects)
    }catch(error){
      if(current!==generation)return
      const issue:ActionReport={intent:'projectManagement',operation:mutation?.report.operation??read,cause:classify(error),
        outcome:mutation?'unknown':'unavailable',attempts:[...attempts,{operation:read,result:'failed'}]}
      if(mutation)mutation.report=issue
      publish({...value,busy:false,issue})
      return
    }
    if(current!==generation)return
    const selection=value.selection.filter(row=>!projects.some(p=>p.projectId===row.projectId))
    if(mutation){
      const result=outcome(mutation,projects)
      if(result!=='confirmed'){
        if(result==='unchanged'&&mutation.rejections){
          const {rejections}=mutation
          mutation=undefined
          publish({...value,projects,busy:false,selection,issue:undefined,rejections})
          return
        }
        const issue:ActionReport={...mutation.report,outcome:result,attempts:[...attempts,{operation:read,result:'ok'}]}
        mutation.report=issue
        publish({...value,projects,busy:false,issue})
        return
      }
      mutation=undefined
      retry=undefined
    }
    publish({...value,projects,busy:false,selection,issue:undefined})
  }
  async function write(operation:typeof add|typeof reorder,payload:Data,catalog:Project[]){
    if(value.busy||value.issue||!value.projects)return
    const before=value.projects.map(p=>p.projectId)
    const request=retry?.action===operation&&JSON.stringify(retry.payload)===JSON.stringify(payload)?retry:command(operation,target,payload)
    const report:ActionReport={intent:'projectManagement',operation,outcome:'unknown',cause:'theActivityProjectsChangedRefreshTheList',attempts:[]}
    const intent:Mutation={request,before,selection:payload.selection as Selection[]|undefined,order:payload.projectIds as string[]|undefined,report}
    mutation=intent
    writing=true
    publish({...value,busy:true})
    try{
      const reply=await timed(send,request)
      if(operation===add?reply.workspaceId!==target.workspaceId:JSON.stringify(reply.projectIds)!==JSON.stringify(intent.order))
        throw appError('invalidResponse')
      report.attempts.push({operation,result:'ok'})
    }catch(error){
      report.cause=classify(error)
      report.attempts.push({operation,result:'failed'})
      if(intent.selection&&!['EACCES','ENOENT','ENOTDIR'].includes(report.cause))
        intent.rejections=branchRejection(add,error,catalog,intent.selection)
    }finally{writing=false}
    await refresh()
  }
  return {
    get:()=>value,subscribe:(notify:()=>void)=>{listeners.add(notify);return ()=>{listeners.delete(notify)}},
    refresh,
    change:(next:Selection[]|((rows:Selection[])=>Selection[]))=>{
      if(mutation?.selection)return
      const selection=typeof next==='function'?next(value.selection):next
      if(selection!==value.selection)publish({...value,selection})
    },
    include:(selection:Selection[],catalog:Project[])=>write(add,{selection},catalog),
    move:(index:number,step:number)=>{
      const previousProjectIds=value.projects?.map(p=>p.projectId)
      if(!previousProjectIds?.[index]||!previousProjectIds[index+step])return
      const projectIds=[...previousProjectIds]
      projectIds.splice(index+step,0,...projectIds.splice(index,1))
      return write(reorder,{projectIds,previousProjectIds},[])
    },
    recover:()=>{
      if(value.busy)return
      if(!mutation||value.issue?.outcome==='unknown'){void refresh();return}
      retry=value.issue?.outcome==='unchanged'?mutation.request:undefined
      mutation=undefined
      publish({...value,issue:undefined,selection:value.selection.filter(row=>!value.projects?.some(p=>p.projectId===row.projectId))})
    }
  }
}
