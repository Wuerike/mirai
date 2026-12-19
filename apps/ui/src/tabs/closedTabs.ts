import { ApplicationError, command, hasTabAxis, layoutFor, tabKey, withTabLayout,
  type Status, type TabGroupId, type TabLayout, type TabStrip, type WorkspaceTab } from '@mirai/contracts'
import { baseName, parentPath, type Entry } from '../explorer/tree'

export type ClosedTab = {tab:WorkspaceTab; group:TabGroupId; index:number; collapsed?:{ before:TabLayout; after:TabLayout }}

/** Only confirmed closes enter the history. Opening the same resource by any route consumes its entry. */
export function updateHistory(history:ClosedTab[],before:TabStrip,after:TabStrip,closed?:string) {
  if(!history.length && !closed)return history
  const open=new Set(after.tabs.map(tabKey))
  const remaining=history.filter(({tab})=>!open.has(tabKey(tab)) && tabKey(tab)!==closed)
  if(closed){
    const tab=before.tabs.find(tab=>tabKey(tab)===closed)
    const previous=layoutFor(before), current=layoutFor(after)
    const group=previous.groups.find(group=>group.keys.includes(closed))
    if(tab && tab.kind!=='untitled' && group)remaining.push({tab,group:group.id,index:group.keys.indexOf(closed),
      collapsed:current.groups.some(item=>item.id===group.id) ? undefined : {before:previous,after:current}})
  }
  return remaining.slice(-20)
}

function restore(state:TabStrip,entry:ClosedTab) {
  const key=tabKey(entry.tab)
  const layout=layoutFor(state)
  const groups=[...layout.groups]
  const collapsed=entry.collapsed
  if(collapsed && !groups.some(group=>group.id===entry.group) &&
    JSON.stringify(layout.split)===JSON.stringify(collapsed.after.split) &&
    groups.every((group,index)=>group.id===collapsed.after.groups[index]?.id && group.keys.length)){
    const {split,ratio,rowRatio}=collapsed.before
    const restored=collapsed.before.groups.map(group=>group.id===entry.group ? {id:entry.group,keys:[key],selected:key} :
      groups.find(current=>current.id===group.id)!)
    return withTabLayout({...state,tabs:[...state.tabs,entry.tab]},{
      groups:restored,focus:entry.group,split,
      ratio:hasTabAxis(layout.split,'columns') ? layout.ratio : ratio,
      rowRatio:hasTabAxis(layout.split,'rows') ? layout.rowRatio : rowRatio,
    })
  }
  const group=groups.find(group=>group.id===entry.group) ?? groups.find(group=>group.id===layout.focus)!
  const keys=[...group.keys]
  keys.splice(group.id===entry.group ? entry.index : keys.length,0,key)
  groups[groups.indexOf(group)]={...group,keys,selected:key}
  return withTabLayout({...state,tabs:[...state.tabs,entry.tab]},{...layout,groups,focus:group.id})
}

async function available(tab:WorkspaceTab) {
  if(tab.kind==='terminal'){
    if(!tab.terminalId)return false
    const {terminals}=await window.mirai!.command(command('terminal.list',tab.target))
    return (terminals as {id:string}[]).some(item=>item.id===tab.terminalId)
  }
  if(tab.kind==='file'){
    const {entries}=await window.mirai!.command(command('files.list',tab.target,{path:parentPath(tab.path)}))
    return (entries as Entry[]).some(item=>!item.directory && item.name===baseName(tab.path))
  }
  if(tab.kind==='diff' && tab.file){
    const status=await window.mirai!.command(command('git.status',tab.target)) as unknown as Status
    return (tab.staged ? status.staged : status.changes).some(change=>change.path===tab.file)
      || status.conflicts.some(change=>change.path===tab.file)
  }
  // tabs.save checks the session and checkout in the same transaction as the new strip.
  return true
}

export async function reopenLast(state:TabStrip,history:ClosedTab[],save:(strip:TabStrip)=>Promise<TabStrip>) {
  while(history.length){
    const entry=history[history.length-1]
    const key=tabKey(entry.tab)
    try{
      if(!state.tabs.some(tab=>tabKey(tab)===key) && await available(entry.tab))
        return await save(restore(state,entry))
    }catch(error){
      // Keep the entry on transient failures and revision retries.
      const unavailable=error instanceof ApplicationError &&
        ['sessionUnavailable','checkoutUnavailableInThisActivity','terminalUnavailableForThisTarget'].includes(error.issue.code)
      if(!unavailable && !/\b(?:ENOENT|ENOTDIR)\b/.test(String(error)))throw error
    }
    history.pop()
  }
  return state
}
