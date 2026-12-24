import { useCallback,useRef,useState } from 'react'
import { ApplicationError,command,hasTabAxis,layoutFor,moveTab,removeTab,splitTab,tabKey,withTabLayout,
  type Target,type TabAxis,type TabSide,type TabAnchor,type TabGroupId,type TabStrip,type WorkspaceTab } from '@mirai/contracts'
import { type ClosedTab,reopenLast,updateHistory } from './closedTabs'
import { forgetTabViews } from './tabViewState'
import { errorText } from '../ui/useAction'

export function stripKey(target:Target) {
  return JSON.stringify([target.environmentId,target.workspaceId])
}
export type TabEdit = {resetLayout:true} | {open:WorkspaceTab;group?:TabGroupId} | {select:string} | {close:string;remember?:boolean} | {reopen:true} | {focus:TabGroupId}
  | {replace:{from:string;tab:WorkspaceTab}[]} | {split:string;side:TabSide;group?:TabGroupId} | {resize:number;axis:TabAxis}
  | {move:string;group:TabGroupId;anchor:TabAnchor}
function apply(state:TabStrip,edit:Exclude<TabEdit,{reopen:true}>):TabStrip {
  if('close' in edit) return removeTab(state,edit.close)
  if('split' in edit) return splitTab(state,edit.split,edit.side,edit.group)
  if('move' in edit) return moveTab(state,edit.move,edit.group,edit.anchor)
  const layout=layoutFor(state)
  if('resetLayout' in edit){
    if(!layout.split)return state
    return withTabLayout(state,{focus:'primary',ratio:.5,
      groups:[{id:'primary',keys:state.tabs.map(tabKey),selected:state.selected}]})
  }
  if('resize' in edit) {
    const ratio=edit.axis==='columns' ? 'ratio' : 'rowRatio'
    return hasTabAxis(layout.split,edit.axis) && edit.resize!==(layout[ratio] ?? .5)
      ? {...state,layout:{...layout,[ratio]:edit.resize}} : state
  }
  if('focus' in edit) return edit.focus!==layout.focus && layout.groups.some(group=>group.id===edit.focus)
    ? withTabLayout(state,{...layout,focus:edit.focus})
    : state
  if('replace' in edit) {
    // A renamed or moved file keeps its place in the strip, and its selection.
    const swaps=new Map(edit.replace.map(r=>[r.from,r.tab]))
    if(!state.tabs.some(t=>swaps.has(tabKey(t)))) return state
    const tabs=state.tabs.map(t=>swaps.get(tabKey(t)) ?? t)
    const nextKey=(key:string)=>{const tab=swaps.get(key);return tab ? tabKey(tab) : key}
    const groups=layout.groups.map(group=>({...group,keys:group.keys.map(nextKey),selected:group.selected===null ? null : nextKey(group.selected)}))
    return withTabLayout({...state,tabs},{...layout,groups})
  }
  const key='select' in edit ? edit.select : tabKey(edit.open)
  const existing=layout.groups.find(group=>group.keys.includes(key))
  // Selecting an existing tab carries just its key. A stale selection cannot reopen a closed tab.
  if(!existing && 'select' in edit) return state
  if(existing?.selected===key && existing.id===layout.focus)return state
  const requested='open' in edit && layout.groups.find(group=>group.id===edit.group)
  const focus=existing?.id ?? (requested ? requested.id : layout.focus)
  const tabs=existing || !('open' in edit) ? state.tabs : [...state.tabs,edit.open]
  const groups=layout.groups.map(group=>group.id!==focus ? group :
    {...group,selected:key,keys:existing ? group.keys : [...group.keys,key]})
  return withTabLayout({...state,tabs},{...layout,groups,focus})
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
  const closed=useRef(new Map<string,ClosedTab[]>())
  const queues=useRef(new Map<string,Promise<void>>())
  const generations=useRef(new Map<string,number>())
  const update=useCallback((target:Target,edit?:TabEdit)=>{
    const key=stripKey(target)
    if(edit && 'reopen' in edit && !queues.current.has(key) && !closed.current.has(key))return Promise.resolve()
    const generation=(generations.current.get(key) ?? 0)+1
    generations.current.set(key,generation)
    if(edit && !('reopen' in edit))setStrips(previous=>previous[key] ? {...previous,[key]:apply(previous[key],edit)} : previous)
    const job=(queues.current.get(key) ?? Promise.resolve()).catch(()=>{}).then(async()=>{
      async function change(){
        const state=await window.mirai!.command(command('tabs.read',target)) as TabStrip
        const history=closed.current.get(key) ?? []
        const save=async (strip:TabStrip)=>await window.mirai!.command(command('tabs.save',target,strip)) as TabStrip
        let next=state
        if(edit && 'reopen' in edit)next=await reopenLast(state,history,save)
        else if(edit){
          const changed=apply(state,edit)
          if(changed!==state)next=await save(changed)
        }
        const openKeys=new Set(next.tabs.map(tabKey))
        for(const tab of state.tabs)if(!openKeys.has(tabKey(tab)))forgetTabViews(tabKey(tab))
        const removed=next!==state && edit && 'close' in edit && edit.remember ? edit.close : undefined
        const remaining=updateHistory(history,state,next,removed)
        if(remaining.length)closed.current.set(key,remaining)
        else closed.current.delete(key)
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
