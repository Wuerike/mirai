import {command,type Command} from '@mirai/contracts'
import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {synchronize,verifySync,type SyncOperation,type SyncFailure} from './projectSync'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import type {Project} from './Catalog'
import {changeDefaultBranch,checkedDetails,detailCall,detailFailure,launchProjectEditor,type BranchChange,type Details} from './projectDetails'

type Pending={save?:BranchChange;editor?:ActionReport;sync?:SyncFailure;busy?:'editor'|'save'|'fetch'|'pull'}
const actions=new Map<string,Pending>()
const listeners=new Set<()=>void>()
function subscribe(notify:()=>void){
  listeners.add(notify)
  return ()=>{listeners.delete(notify)}
}
const refreshReaders=new Map<string,()=>void>()
const call=(request:Command)=>window.mirai!.command(request)

export function useProjectDetails(project:Project,refresh:()=>Promise<unknown>){
  const scope=JSON.stringify([project.environmentId,project.id,project.path])
  const pending:Pending=useSyncExternalStore(subscribe,()=>actions.get(scope))??{}
  function patch(update:Pending){
    const next={...actions.get(scope),...update}
    if(next.save||next.editor||next.sync||next.busy)actions.set(scope,next)
    else actions.delete(scope)
    for(const notify of listeners)notify()
  }
  const [info,setInfo]=useState<Details>()
  const [failure,setFailure]=useState<ActionReport>()
  const [revision,reload]=useState(0)
  const [loading,setLoading]=useState(true)
  const current=useRef(0)
  useEffect(()=>{
    const generation=++current.current
    const request=command('project.details',{environmentId:project.environmentId},{
      projectId:project.id,path:project.path,reference:project.reference,
    })
    setLoading(true)
    if(!revision)setInfo(undefined)
    void detailCall(call,request).then(reply=>checkedDetails(reply,project)).then(data=>{
      if(current.current!==generation)return
      setInfo(data)
      setFailure(previous=>data.unavailable?.length?detailFailure('project.details','partial',previous,'changed'):undefined)
      setLoading(false)
    },error=>{
      if(current.current!==generation)return
      setInfo(undefined)
      setFailure(previous=>detailFailure('project.details',classify(error),previous))
      setLoading(false)
    })
    return ()=>{current.current++}
  },[project,revision])
  useEffect(()=>{
    const update=()=>reload(value=>value+1)
    refreshReaders.set(scope,update)
    return ()=>{if(refreshReaders.get(scope)===update)refreshReaders.delete(scope)}
  },[scope])
  async function sync(operation:SyncOperation){
    const running=actions.get(scope)
    if(running?.busy||loading)return
    const previous=running?.sync
    if(previous?.issue.outcome==='changed'){patch({sync:undefined});return}
    if(!previous&&(!info||info.busy))return
    const generation=current.current
    patch({busy:operation==='project.fetch'?'fetch':'pull'})
    try{
      const result=previous&&(!info||previous.issue.outcome==='unknown')?await verifySync(call,project,previous):
        await synchronize(call,project,info!,operation,previous)
      patch({sync:result.failure})
      if(generation!==current.current){
        refreshReaders.get(scope)?.()
      }else if(result.info){
        setInfo(result.info)
        setFailure(result.info.unavailable?.length?detailFailure('project.details','partial',undefined,'changed'):undefined)
      }
    }finally{patch({busy:undefined})}
  }
  async function editor(){
    if(actions.get(scope)?.busy)return
    if(pending.editor?.outcome==='unknown'){patch({editor:undefined});return}
    patch({busy:'editor'})
    const issue=await launchProjectEditor(call,project,pending.editor)
    patch({editor:issue,busy:undefined})
  }
  const retry=()=>reload(value=>value+1)
  async function save(reference:string,previous?:BranchChange){
    if(actions.get(scope)?.busy)return
    if(previous?.issue.outcome==='changed'){patch({save:undefined});return}
    if(previous?.issue.outcome==='unchanged'&&['selectAnAvailableBranchInTheClone','projectBranchUnavailable'].includes(previous.issue.cause)){
      patch({save:undefined});retry();return
    }
    patch({busy:'save'})
    try{
      const result=await changeDefaultBranch(call,project,reference,previous)
      patch({save:result})
      if(!result||result.issue.outcome==='changed')await refresh()
    }finally{patch({busy:undefined})}
  }
  return {info,loading,failure,pending,retry,retryRemote:()=>{setInfo(undefined);retry()},editor,save,sync,dismiss:(kind:'save'|'editor'|'sync')=>patch({[kind]:undefined})}
}
