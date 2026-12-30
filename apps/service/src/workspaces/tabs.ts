import { appError, isRecord, isTarget, isUntitledId, untitledDraftPath, layoutFor, removeTab, tabKey, validTabLayout, withTabLayout,
  type Command, type TabStrip, type Target, type WorkspaceTab } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { readyCheckout } from '../files/files'

function withTerminalNames(store:Store,workspace:string,tabs:WorkspaceTab[]) {
  if(!tabs.some(tab=>tab.kind==='terminal' && tab.terminalId)) return tabs
  const rows=store.sql.prepare(`SELECT json_extract(payload,'$.id') AS id,json_extract(payload,'$.name') AS name
    FROM events WHERE kind='terminal.renamed' AND json_extract(target,'$.workspaceId')=? ORDER BY sequence`).all(workspace)
  const names=new Map(rows.map(row=>[String(row.id),String(row.name)]))
  return tabs.map(tab=>{
    if(tab.kind!=='terminal' || !tab.terminalId) return tab
    const name=names.get(tab.terminalId)
    return name===undefined ? tab : {...tab,name}
  })
}

export function readTabs(store:Store,workspace:string):TabStrip {
  store.sql.exec(`CREATE TABLE IF NOT EXISTS workspace_tabs (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
    revision INTEGER NOT NULL, tabs TEXT NOT NULL, selected TEXT, layout TEXT)`)
  const row=store.sql.prepare('SELECT * FROM workspace_tabs WHERE workspace_id=?').get(workspace)
  if(row) {
    const state={
      revision:Number(row.revision),tabs:withTerminalNames(store,workspace,JSON.parse(String(row.tabs))),selected:row.selected as string|null,
      layout:typeof row.layout==='string' ? JSON.parse(row.layout) : undefined,
    }
    return {...state,layout:layoutFor(state)}
  }
  // Until the first tabs.save, use the initial session. Older activities put it in the event target or had none.
  const created=store.sql.prepare(`SELECT COALESCE(json_extract(payload,'$.initialSession'),target) AS target FROM events WHERE kind='workspace.created'
    AND json_extract(target,'$.workspaceId')=? LIMIT 1`).get(workspace)
  const target:Target|undefined=created && JSON.parse(String(created.target))
  const tabs:WorkspaceTab[]=target?.sessionId ? [{kind:'session',target}] : []
  const state={revision:0,tabs,selected:tabs.length ? tabKey(tabs[0]) : null}
  return {...state,layout:layoutFor(state)}
}

function saveTabs(store:Store, workspace:string, state:TabStrip) {
  const layout=layoutFor(state)
  store.sql.prepare('INSERT OR REPLACE INTO workspace_tabs (workspace_id,revision,tabs,selected,layout) VALUES(?,?,?,?,?)')
    .run(workspace,state.revision,JSON.stringify(state.tabs),state.selected,JSON.stringify(layout))
  return {...state,layout}
}

/** Part of the same transaction that ends the session. In-flight tab saves must see the revision change. */
export function removeSessionTab(store:Store, workspace:string, id:string) {
  const state=readTabs(store,workspace)
  const tab=state.tabs.find(tab=>tab.kind==='session' && tab.target.sessionId===id)
  if(tab)saveTabs(store,workspace,{...removeTab(state,tabKey(tab)),revision:state.revision+1})
}

export function workspaceTabs(store:Store, request:Command) {
  try{return accessTabs(store,request)}
  catch(error){
    // Only structured causes survive the service boundary. Never parse a localized SQLite message.
    if(error instanceof Error && 'code' in error){
      const sqlite=error.code==='ERR_SQLITE_ERROR' && 'errcode' in error ? error.errcode : undefined
      if(error.code==='EACCES' || sqlite===8 /* SQLITE_READONLY */)throw appError('tabStorageDenied')
      if(error.code==='ENOSPC' || sqlite===13 /* SQLITE_FULL */)throw appError('tabStorageFull')
      if(error.code==='EBUSY' || sqlite===5 /* SQLITE_BUSY */)throw appError('tabStorageBusy')
    }
    throw error
  }
}

function accessTabs(store:Store, request:Command) {
  const workspace=request.target.workspaceId ?? ''
  if(!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(workspace)) throw appError('unknownActivity')
  if(request.action==='tabs.read') return readTabs(store,workspace)
  return store.once(request,()=>{
    const current=readTabs(store,workspace), {revision,tabs,selected,layout}=request.payload
    if(revision!==current.revision) throw appError('tabRevisionChanged')
    if(!Array.isArray(tabs)) throw appError('invalidTabs')
    for(const tab of tabs) {
      if(!isRecord(tab) || !isTarget(tab.target) || tab.target.workspaceId!==workspace || tab.target.environmentId!==store.environmentId)
        throw appError('tabBelongsToAnotherActivity')
      if(tab.kind==='session' || tab.kind==='subagent') {
        const session=store.sql.prepare('SELECT ended_at FROM chat_sessions WHERE workspace=? AND id=?').get(workspace,tab.target.sessionId ?? '')
        // A subagent tab shows recorded history even after its session ends.
        if(!session || (tab.kind==='session' && session.ended_at!==null)) throw appError('sessionUnavailable')
        if(tab.kind==='subagent' && (typeof tab.toolUseId!=='string' || !tab.toolUseId.trim() || tab.toolUseId.includes('\0') || tab.toolUseId.length>256 || typeof tab.name!=='string')) throw appError('invalidSubagentTab')
      } else {
        if(tab.kind==='file') {
          if(typeof tab.path!=='string' || /[\\\0]/.test(tab.path) || tab.path.split('/').some(part=>!part || part==='.' || part==='..' || part.toLowerCase()==='.git')) throw appError('invalidTabPath')
        } else if(tab.kind==='untitled') {
          if(!isUntitledId(tab.id) || typeof tab.number!=='number' || !Number.isSafeInteger(tab.number) || tab.number<1)throw appError('invalidTabType')
        } else if (!['diff','terminal'].includes(String(tab.kind)) || typeof tab.name!=='string' || typeof tab.path!=='string') throw appError('invalidTabType')
        if(tab.kind==='diff' && (tab.file!==undefined && (typeof tab.file!=='string' || /[\\\0]/.test(tab.file) ||
          tab.file.split('/').some(part=>!part || part==='.' || part==='..')) || (tab.staged!==undefined && typeof tab.staged!=='boolean'))) throw appError('invalidDiffTab')
        if(tab.target.worktreeId || tab.target.projectId) {
          // Retain existing entries when a checkout is unavailable, so it can still be closed.
          if(!current.tabs.some(old=>tabKey(old)===tabKey(tab as WorkspaceTab))) readyCheckout(store,tab.target)
        }
      }
    }
    const keys=tabs.map(tabKey)
    if(new Set(keys).size!==keys.length || (keys.length ? typeof selected!=='string' || !keys.includes(selected) : selected!==null))
      throw appError('invalidTabSelection')
    const state={tabs:withTerminalNames(store,workspace,tabs),selected:selected as string|null,revision:current.revision+1}
    // Closing a temporary document removes its persisted buffer in the same transaction.
    if(store.sql.prepare("SELECT 1 FROM sqlite_master WHERE name='file_drafts'").get()){
      for(const old of current.tabs)if(old.kind==='untitled' && !keys.includes(tabKey(old)))
        store.sql.prepare('DELETE FROM file_drafts WHERE workspace_id=? AND worktree_id=? AND path=?')
          .run(workspace,old.target.worktreeId??'',untitledDraftPath(old.id))
    }
    if(layout===undefined)return saveTabs(store,workspace,state)
    if(!validTabLayout(tabs,layout))throw appError('invalidTabSelection')
    const next=withTabLayout(state,layout)
    if(next.selected!==selected)throw appError('invalidTabSelection')
    return saveTabs(store,workspace,next)
  })
}

/** Save As changes the resource of the existing tab while keeping its position and pane. */
export function replaceUntitledTab(store:Store,workspace:string,from:string,file:Extract<WorkspaceTab,{kind:'file'}>) {
  const state=readTabs(store,workspace)
  if(!state.tabs.some(tab=>tabKey(tab)===from))return
  const key=tabKey(file)
  if(state.tabs.some(tab=>tabKey(tab)===key))throw appError('invalidTabSelection')
  const layout=layoutFor(state)
  const groups=layout.groups.map(group=>({...group,keys:group.keys.map(id=>id===from?key:id),
    selected:group.selected===from?key:group.selected}))
  const tabs=state.tabs.map(tab=>tabKey(tab)===from?file:tab)
  return saveTabs(store,workspace,withTabLayout({...state,tabs,revision:state.revision+1},{...layout,groups}))
}
