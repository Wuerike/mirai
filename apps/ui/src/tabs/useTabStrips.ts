import { useCallback,useRef,useState } from 'react'
import {command,tabKey,type Target,type TabStrip,type WorkspaceTab} from '@mirai/contracts'

export function stripKey(target:Target) {
  return target.workspaceId ? JSON.stringify([target.environmentId,target.workspaceId]) : 'globals'
}
type Edit = {open:WorkspaceTab} | {close:string}
function apply(state:TabStrip,edit:Edit):TabStrip {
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
export async function flushTabs() {
  while(pending.size)await Promise.all([...pending])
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
        const global=key==='globals'
        const profileKey='mirai.global-tabs'
        const stored=global && localStorage.getItem(profileKey)
        const state:TabStrip=global ? stored ? JSON.parse(stored) : {tabs:[],selected:null,revision:0}
          : await window.mirai!.command(command('tabs.read',target)) as TabStrip
        let next=edit ? apply(state,edit) : state
        if(global && !stored && !edit && target.sessionId) next=apply(state,{open:{kind:'session',target}})
        if(next!==state){
          if(global) localStorage.setItem(profileKey,JSON.stringify(next))
          else next=await window.mirai!.command(command('tabs.save',target,next)) as TabStrip
        }
        if(generations.current.get(key)===generation)setStrips(previous=>({...previous,[key]:next}))
        setError('')
      }
      try {await change()} catch(error){
        if(String(error).includes('revisão')) await change()
        else throw error
      }
    }).catch(async err=>{
      setError(String(err))
      if(target.workspaceId && generations.current.get(key)===generation){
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
