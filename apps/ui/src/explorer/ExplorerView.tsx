import {useMemo,useState,useSyncExternalStore} from 'react'
import {t} from '../settings/text'
import {Button,Notice} from '../ui'
import {Details} from '../tabs/TabRecoveryNotice'
import {classify,type ActionReport} from '../tabs/tabRecovery'
import {readView,writeView,type SavedView} from './rules'

function report(operation:'explorer.view.read'|'explorer.view.save',error:unknown):ActionReport{
  const cause=error instanceof Error&&error.name==='QuotaExceededError'?'ENOSPC':
    error instanceof Error&&error.name==='SecurityError'?'EACCES':classify(error)
  return {intent:'explorerView',operation,cause,outcome:'unavailable',attempts:[{operation,result:'failed'}]}
}

const unsaved=new Map<string,{view:SavedView;issue:ActionReport}>()
export function explorerView(id:string,storage=()=>localStorage){
  function read(){
    let issue:ActionReport|undefined
    const view=readView({getItem:key=>storage().getItem(key)},id,error=>{issue=report('explorer.view.read',error)})
    return {view,issue}
  }
  let state=unsaved.get(id)??read()
  const listeners=new Set<()=>void>()
  function persist(view:SavedView){
    try{
      writeView(storage(),id,view)
      state={view,issue:undefined}
      unsaved.delete(id)
    }catch(error){
      const pending={view,issue:report('explorer.view.save',error)}
      state=pending
      unsaved.set(id,pending)
    }
    for(const notify of listeners)notify()
  }
  return {
    subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},
    get:()=>state,
    save(change:(view:SavedView)=>SavedView){
      const next=change(state.view)
      if(next===state.view)return
      if(!state.issue){persist(next);return}
      // If the original preference could not be read, only an explicit save may replace it.
      const pending={view:next,issue:state.issue}
      state=pending
      unsaved.set(id,pending)
      for(const notify of listeners)notify()
    },
    recover(){
      if(unsaved.has(id))persist(state.view)
      else{
        state=read()
        for(const notify of listeners)notify()
      }
    }
  }
}

export function useExplorerView(id:string){
  const manager=useMemo(()=>explorerView(id),[id])
  const {view,issue}=useSyncExternalStore(manager.subscribe,manager.get,manager.get)
  const [details,show]=useState(false)
  const write=issue?.operation==='explorer.view.save'
  const replace=!write&&unsaved.has(id)
  const notice=issue&&<div className="explorer-view-issue">
    <Notice tone="warn" actions={<>
      <Button size="sm" onClick={manager.recover}>{t(replace?'explorerViewReplace':write?'explorerViewAgain':'creationCheck')}</Button>
      <Button variant="ghost" size="sm" onClick={()=>show(true)}>{t('tabDetails')}</Button>
    </>}>
      <p role="status">{t(replace?'explorerViewLocal':write?'explorerViewSave':'explorerViewRead')}</p>
    </Notice>
    {details&&<Details issue={issue} close={()=>show(false)}/>}
  </div>
  return {view,save:manager.save,notice}
}
