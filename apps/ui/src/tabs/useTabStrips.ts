import { useRef,useState } from 'react'
import { ApplicationError,command,hasTabAxis,layoutFor,moveTab,removeTab,splitTab,tabKey,withTabLayout,
  type Target,type TabGroupId,type TabStrip,type WorkspaceTab } from '@mirai/contracts'
import { prepareReopen,updateHistory } from './closedTabs'
import { forgetTabViews } from './tabViewState'
import { arrangement,classify,type LayoutEdit,TabRecovery,type Operation,type TabIssue } from './tabRecovery'

export function stripKey(target:Target) {
  return JSON.stringify([target.environmentId,target.workspaceId])
}
export type TabEdit = LayoutEdit | {open:WorkspaceTab;group?:TabGroupId;background?:boolean} | {select:string} | {close:string;remember?:boolean} | {reopen:true;key?:string} | {focus:TabGroupId}
  | {replace:{from:string;tab:WorkspaceTab}[]}
function apply(state:TabStrip,edit:Exclude<TabEdit,{reopen:true;key?:string}>):TabStrip {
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
  // Persisted subagent keys predate conversation IDs. A reused call must show the requested conversation.
  if(existing&&'open' in edit&&edit.open.kind==='subagent'){
    const tab=state.tabs.find(tab=>tabKey(tab)===key)
    if(tab&&tab.target.conversationId!==edit.open.target.conversationId)
      state={...state,tabs:state.tabs.map(value=>value===tab?edit.open:value)}
  }
  const background='open' in edit && edit.background
  if(background && existing)return state
  if(existing?.selected===key && existing.id===layout.focus)return state
  const requested='open' in edit && layout.groups.find(group=>group.id===edit.group)
  const focus=existing?.id ?? (requested ? requested.id : layout.focus)
  const tabs=existing || !('open' in edit) ? state.tabs : [...state.tabs,edit.open]
  const groups=layout.groups.map(group=>group.id!==focus ? group :
    {...group,selected:background ? group.selected : key,keys:existing ? group.keys : [...group.keys,key]})
  return withTabLayout({...state,tabs},{...layout,groups,focus:background ? layout.focus : focus})
}

const pending=new Set<Promise<void>>()
const failures=new Map<string,{error:unknown;verify?:()=>Promise<void>}>()
export async function flushTabs(strict=false,verify=false) {
  while(pending.size)await Promise.all([...pending])
  if(verify)await Promise.all([...failures.values()].map(item=>item.verify?.()))
  if(strict && failures.size)throw failures.values().next().value?.error
}

async function persist(target:Target,edit:TabEdit|undefined,id:number,recovery:TabRecovery,expected?:TabStrip) {
  const close=edit && 'close' in edit ? edit : undefined
  const reopen=edit && 'reopen' in edit ? edit : undefined
  const entry=reopen && (reopen.key ? recovery.history.find(item=>tabKey(item.tab)===reopen.key) : recovery.history.at(-1))
  const key=close?.close ?? (entry && tabKey(entry.tab))
  const layout=edit && ('move' in edit || 'split' in edit || 'resize' in edit || 'resetLayout' in edit) ? edit : undefined
  const intent=close?'closeTab':entry?'reopenTab':layout ? 'move' in layout?'moveTab':'split' in layout?'splitPane':
    'resize' in layout?'resizePane':'resetPanes' :edit?'editTabs':'loadTabs'
  const slot=key ?? (layout && 'move' in layout ? 'position:'+layout.move :
    layout && 'split' in layout ? 'position:'+layout.split : layout && 'resize' in layout ? 'resize:'+layout.axis : intent)
  const previous=recovery.pending.get(slot)?.issue
  const attempts:TabIssue['attempts']=previous?.intent===intent && edit ? [...previous.attempts] : []
  let before:TabStrip|undefined,desired:TabStrip|undefined
  const lastOperation=()=>attempts[attempts.length-1].operation
  async function run<T>(name:Operation,fn:()=>Promise<T>){
    const attempt:TabIssue['attempts'][number]={operation:name,result:'ok'}
    attempts.push(attempt)
    try{return await fn()}catch(error){
      attempt.result=classify(error)==='tabRevisionChanged'?'conflict':'failed'
      throw error
    }
  }
  function send(name:'tabs.read'|'tabs.save',strip?:TabStrip){
    return run(name,async()=>{
      if(!window.mirai)throw new ApplicationError({code:'serviceDisconnected',args:[]})
      return await window.mirai.command(command(name,target,strip)) as TabStrip
    })
  }
  function unavailable(cause:string){
    recovery.history=recovery.history.filter(item=>item!==entry)
    recovery.pending.set(slot,{issue:{id,intent,key,tab:entry?.tab,operation:lastOperation(),attempts,cause,outcome:'unavailable'},error:undefined})
    return before
  }
  async function change(conflict?:ApplicationError){
    const state=await send('tabs.read')
    recovery.confirm(state)
    if(layout && conflict && before && desired && arrangement(before)!==arrangement(state)){
      // The same group id may now designate a different set of tabs.
      if(arrangement(desired)!==arrangement(state)){
        const issue:TabIssue={id,intent,operation:'tabs.save',cause:'tabRevisionChanged',outcome:'unchanged',attempts}
        recovery.pending.set(slot,{issue,before,desired,layout,error:conflict})
      }
      return state
    }
    before=state
    if(!edit || expected && arrangement(expected)!==arrangement(state))return state
    let changed:TabStrip
    if('reopen' in edit){
      if(!entry || !recovery.history.includes(entry))return state
      const tab=entry.tab
      const lookup=tab.kind==='file'?'files.list':tab.kind==='terminal'?'terminal.list':tab.kind==='diff' && tab.file?'git.status':undefined
      const restored=lookup ? await run(lookup,()=>prepareReopen(state,entry)) : await prepareReopen(state,entry)
      if(!restored)return unavailable('missing')
      changed=restored
    }else changed=apply(state,edit)
    if(changed===state)return state
    desired=changed
    const next=await send('tabs.save',changed)
    const open=new Set(next.tabs.map(tabKey))
    for(const tab of state.tabs)if(!open.has(tabKey(tab)))forgetTabViews(tabKey(tab))
    recovery.pending.delete(slot)
    recovery.history=updateHistory(recovery.history,state,next,close?.remember ? close.close : undefined)
    recovery.confirm(next)
    return next
  }
  try{
    try{return await change()}catch(error){
      if(!(error instanceof ApplicationError && error.issue.code==='tabRevisionChanged'))throw error
      return await change(error)
    }
  }catch(error){
    const cause=classify(error),operation=lastOperation()
    const opening=edit && 'open' in edit && ['session','terminal','untitled'].includes(edit.open.kind) &&
      !before?.tabs.some(tab=>tabKey(tab)===tabKey(edit.open)) ? edit : undefined
    const tab=opening?.open ?? entry?.tab ?? before?.tabs.find(tab=>tabKey(tab)===key) ?? previous?.tab
    if(entry && (operation==='files.list' && ['ENOENT','ENOTDIR'].includes(cause) ||
      operation==='tabs.save' && cause==='sessionUnavailable' && tab?.kind==='session' &&
      !before?.tabs.some(other=>other.kind==='session')))return unavailable(cause)
    if(!edit && recovery.pending.size){
      for(const item of recovery.pending.values())item.issue={...item.issue,attempts:[...item.issue.attempts,...attempts]}
      return
    }
    // Creating a session or terminal and opening its tab are separate operations.
    // Keep the exact resource so retries never repeat creation.
    const issue:TabIssue={id,intent:opening?'openTab':intent,key:opening?tabKey(opening.open):key,
      tab,operation,attempts,cause,outcome:'unknown'}
    if(expected && !before){
      before=expected
      desired=recovery.pending.get(slot)?.desired
    }
    recovery.pending.set(issue.key??slot,{issue,before,desired,layout,opening,remember:close?.remember,error})
    if(!edit)return
    let actual:TabStrip
    try{actual=await send('tabs.read')}catch{return}
    if(key)issue.tab ??= actual.tabs.find(tab=>tabKey(tab)===key)
    recovery.confirm(actual,issue)
    return actual
  }
}

type Setter<T>=(change:(previous:Record<string,T>)=>Record<string,T>)=>void

export function createTabQueue(setStrips:Setter<TabStrip>,setIssues:Setter<TabIssue[]>) {
  const recoveries=new Map<string,TabRecovery>()
  const queues=new Map<string,Promise<void>>()
  const generations=new Map<string,number>()
  function publish(target:Target,recovery:TabRecovery){
    const key=stripKey(target)
    const failure=[...recovery.pending.values()].find(item=>item.issue.intent!=='loadTabs' && item.error)
    if(failure)failures.set(key,{error:failure.error,
      verify:failure.issue.outcome==='unknown'?()=>update(target):undefined})
    else failures.delete(key)
    const issues=recovery.issues()
    setIssues(previous=>({...previous,[key]:issues}))
  }
  function update(target:Target,edit?:TabEdit,expected?:TabStrip){
    const key=stripKey(target)
    const recovery=recoveries.get(key) ?? new TabRecovery()
    recoveries.set(key,recovery)
    if(edit && 'reopen' in edit && !queues.has(key) && !recovery.history.length)return Promise.resolve()
    const generation=(generations.get(key) ?? 0)+1
    generations.set(key,generation)
    if(edit && !expected && !('reopen' in edit))setStrips(previous=>previous[key] ? {...previous,[key]:apply(previous[key],edit)} : previous)
    const job=(queues.get(key) ?? Promise.resolve()).then(async()=>{
      if(edit && 'open' in edit)recovery.pending.delete(tabKey(edit.open))
      const next=await persist(target,edit,generation,recovery,expected)
      if(generations.get(key)!==generation)return
      if(next)setStrips(previous=>({...previous,[key]:next}))
      publish(target,recovery)
    }).finally(()=>{if(queues.get(key)===job)queues.delete(key);pending.delete(job)})
    pending.add(job)
    queues.set(key,job)
    return job
  }
  function retry(target:Target,issue:TabIssue):Promise<void>{
    const key=stripKey(target),item=[...recoveries.get(key)?.pending.values()??[]].find(entry=>entry.issue===issue)
    if(item?.issue!==issue)return Promise.resolve()
    const active=queues.get(key)
    if(active)return active.then(()=>retry(target,issue))
    if(item.opening && issue.outcome==='confirmedClosed')return update(target,item.opening)
    if(issue.retryLayout && item.layout && item.before)return update(target,item.layout,item.before)
    if(issue.outcome==='unknown' || !issue.key)return update(target)
    return update(target,issue.intent==='reopenTab' ? {reopen:true,key:issue.key} :
      {close:issue.key,remember:item.remember})
  }
  function dismiss(target:Target,issue:TabIssue){
    const key=stripKey(target),recovery=recoveries.get(key)
    const slot=recovery && [...recovery.pending].find(([,entry])=>entry.issue===issue)?.[0]
    if(issue.outcome==='unknown' || !recovery || !slot)return
    recovery.pending.delete(slot)
    publish(target,recovery)
  }
  return {update,retry,dismiss}
}

export function useTabStrips() {
  const [strips,setStrips]=useState<Record<string,TabStrip>>({})
  const [issues,setIssues]=useState<Record<string,TabIssue[]>>({})
  const queue=useRef<ReturnType<typeof createTabQueue>>(undefined)
  queue.current ??= createTabQueue(setStrips,setIssues)
  return {strips,issues,...queue.current}
}
