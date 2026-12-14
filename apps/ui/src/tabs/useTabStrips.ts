import { ApplicationError } from '@mirai/contracts'
import { useCallback,useRef,useState } from 'react'
import {command,tabKey,type Target,type TabStrip,type WorkspaceTab} from '@mirai/contracts'
import { errorText } from '../ui/useAction'

export function stripKey(target:Target) {
  return JSON.stringify([target.environmentId,target.workspaceId])
}
type Edit = {open:WorkspaceTab} | {close:string} | {replace:{from:string;tab:WorkspaceTab}[]}
function apply(state:TabStrip,edit:Edit):TabStrip {
  if('replace' in edit) {
    // A renamed or moved file keeps its place in the strip, and its selection.
    const swaps=new Map(edit.replace.map(r=>[r.from,r.tab]))
    if(!state.tabs.some(t=>swaps.has(tabKey(t)))) return state
    const tabs=state.tabs.map(t=>swaps.get(tabKey(t)) ?? t)
    const chosen=state.selected===null ? undefined : swaps.get(state.selected)
    return {...state,tabs,selected:chosen ? tabKey(chosen) : state.selected}
  }
  if('open' in edit) {
    const selected=tabKey(edit.open)
    if(selected===state.selected) return state
    const tabs=state.tabs.some(t=>tabKey(t)===selected) ? state.tabs : [...state.tabs,edit.open]
    return {...state,tabs,selected}
  }
  const index=state.tabs.findIndex(t=>tabKey(t)===edit.close)
  if(index<0) return state
  const tabs=state.tabs.filter((_,i)=>i!==index)
  const neighbor=tabs[index] ?? tabs[index-1]
  return {...state,tabs,selected:edit.close!==state.selected ? state.selected : neighbor ? tabKey(neighbor) : null}
}

const pending=new Set<Promise<void>>()
const failures=new Map<string,unknown>()
export async function flushTabs(strict=false) {
  while(pending.size)await Promise.all([...pending])
  if(strict && failures.size)throw failures.values().next().value
}

export function useTabStrips() {
  const [strips,setStrips]=useState<Record<string,TabStrip>>({})
  const [error,setError]=useState('')
  const queues=useRef(new Map<string,Promise<void>>())
  const generations=useRef(new Map<string,number>())
  const update=useCallback((target:Target,edit?:Edit)=>{
    const key=stripKey(target)
    const generation=(generations.current.get(key) ?? 0)+1
    generations.current.set(key,generation)
    if(edit)setStrips(previous=>previous[key] ? {...previous,[key]:apply(previous[key],edit)} : previous)
    const job=(queues.current.get(key) ?? Promise.resolve()).catch(()=>{}).then(async()=>{
      async function change(){
        const state=await window.mirai!.command(command('tabs.read',target)) as TabStrip
        let next=edit ? apply(state,edit) : state
        if(next!==state) next=await window.mirai!.command(command('tabs.save',target,next)) as TabStrip
        failures.delete(key)
        if(generations.current.get(key)===generation)setStrips(previous=>({...previous,[key]:next}))
        setError('')
      }
      try {await change()} catch(error){
        if(error instanceof ApplicationError && error.issue.code==='tabRevisionChanged') await change()
        else throw error
      }
    }).catch(async err=>{
      if(edit)failures.set(key,err)
      setError(errorText(err))
      if(generations.current.get(key)===generation){
        try {
          const actual=await window.mirai!.command(command('tabs.read',target)) as TabStrip
          if(generations.current.get(key)===generation)setStrips(previous=>({...previous,[key]:actual}))
        } catch { /* Keep the locally visible strip until the service reconnects. */ }
      }
    }).finally(()=>{if(queues.current.get(key)===job)queues.current.delete(key);pending.delete(job)})
    pending.add(job)
    queues.current.set(key,job)
    return job
  },[])
  return {strips,update,error}
}
