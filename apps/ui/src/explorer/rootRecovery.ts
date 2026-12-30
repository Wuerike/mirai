import {appError,ApplicationError,command,isMessage,type Command,type Data,type Message,type Target} from '@mirai/contracts'
import {detailCall} from '../projects/projectDetails'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {checkedProjects} from '../workspaces/managedProjects'
import type {WorkspaceProject} from '../worktrees/ProjectRow'

type Send=(request:Command)=>Promise<Data>
export type RootProject=WorkspaceProject&{checkoutIssue?:Message}
type Snapshot={projects?:RootProject[];issue?:ActionReport;busy:boolean}
export const availableRoot=(project:RootProject)=>project.state==='Pronta'&&!project.checkoutIssue
export function checkoutFailure(issue:Message):ActionReport{
  const operation='workspace.projects'
  return {operation,intent:'explorerRoot',outcome:'unavailable',cause:classify(new ApplicationError(issue)),
    attempts:[{operation,result:'ok'}]}
}

export function rootController(target:Target,send:Send){
  let state:Snapshot={busy:false}
  let sequence=0
  let lastRevision:number|undefined,visible=false
  const listeners=new Set<()=>void>()
  function publish(next:Snapshot){
    state=next
    for(const listen of listeners)listen()
  }
  return {
    get:()=>state,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}},
    observe(revision:number,observing:boolean){
      const refresh=revision!==lastRevision||observing&&!visible&&!state.busy
      visible=observing
      lastRevision=revision
      if(refresh)return this.read(revision)
    },
    async read(revision:number){
      const current=++sequence
      const operation='workspace.projects'
      publish({...state,busy:true})
      try{
        const result=await detailCall(send,command(operation,target,{revision,inspectRoots:true}))
        if(current!==sequence)return
        const projects:RootProject[]=checkedProjects(result.projects)
        for(const project of projects){
          if(project.checkoutIssue!==undefined&&(project.state!=='Pronta'||!isMessage(project.checkoutIssue)))throw appError('invalidResponse')
        }
        publish({projects,busy:false})
      }catch(error){
        if(current!==sequence)return
        publish({...state,busy:false,issue:{intent:'explorerRoot',operation,outcome:'unavailable',cause:classify(error),
          attempts:[...state.issue?.attempts.slice(-7)??[],{operation,result:'failed'}]}})
      }
    }
  }
}

export type RootTool='editor.open'|'files.reveal'
export async function openRootTool(send:Send,target:Target,operation:RootTool,previous?:ActionReport):Promise<ActionReport|undefined>{
  if(previous?.outcome==='unknown')return
  try{
    const result=await detailCall(send,command(operation,target,operation==='files.reveal'?{path:''}:{}))
    if(!result||operation==='editor.open'&&(typeof result.path!=='string'||!result.path.trim()))throw appError('invalidResponse')
  }catch(error){
    const cause=classify(error)
    const refused=['vsCodeWasNotFoundInTheActivity','fileManagerUnavailableGio','invalidEditor','editorBelongsToADifferentTarget',
      'pathOutsideTheSelectedArea','checkoutUnavailableInThisActivity','worktreeUnavailableInThisActivity',
      'activityFolderUnavailable','activityUnavailable','unknownActivity','EACCES','ENOENT','ENOTDIR'].includes(cause)
    return {intent:'explorerRoot',operation,cause,outcome:refused?'unchanged':'unknown',
      attempts:[...previous?.attempts.slice(-7)??[],{operation,result:'failed'}]}
  }
}
