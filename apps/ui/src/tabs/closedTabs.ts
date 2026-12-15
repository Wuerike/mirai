import { ApplicationError, command, layoutFor, tabKey, withTabLayout,
  type Status, type TabGroupId, type TabStrip, type WorkspaceTab } from '@mirai/contracts'
import { baseName, parentPath, type Entry } from '../explorer/tree'

export type ClosedTab = {tab:WorkspaceTab; group:TabGroupId; index:number; side:number; ratio:number}

/** Only confirmed closes enter the history. Opening the same resource by any route consumes its entry. */
export function updateHistory(history:ClosedTab[],before:TabStrip,after:TabStrip,closed?:string) {
  if(!history.length && !closed)return history
  const open=new Set(after.tabs.map(tabKey))
  const remaining=history.filter(({tab})=>!open.has(tabKey(tab)) && tabKey(tab)!==closed)
  if(closed){
    const tab=before.tabs.find(tab=>tabKey(tab)===closed)
    const {groups,ratio}=layoutFor(before)
    const side=groups.findIndex(group=>group.keys.includes(closed))
    const group=groups[side]
    if(tab && group)remaining.push({tab,group:group.id,index:group.keys.indexOf(closed),side,ratio})
  }
  return remaining.slice(-20)
}

function restore(state:TabStrip,entry:ClosedTab) {
  const key=tabKey(entry.tab)
  const layout=layoutFor(state)
  const groups=[...layout.groups]
  let ratio=layout.ratio
  const index=groups.findIndex(group=>group.id===entry.group)
  if(index>=0){
    const keys=[...groups[index].keys]
    keys.splice(entry.index,0,key)
    groups[index]={...groups[index],keys,selected:key}
  }else{
    // Closing the last tab of a split removes that group and resets the divider.
    const group={id:entry.group,keys:[key],selected:key}
    if(state.tabs.length){
      groups.splice(entry.side,0,group)
      ratio=entry.ratio
    }else groups[0]=group
  }
  return withTabLayout({...state,tabs:[...state.tabs,entry.tab]},{groups,focus:entry.group,ratio})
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
