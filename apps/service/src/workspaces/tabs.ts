import { isRecord, isTarget, tabKey, type Command, type TabStrip, type WorkspaceTab } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { readyCheckout } from '../files/files'

export function workspaceTabs(store:Store, request:Command) {
  const workspace=request.target.workspaceId ?? ''
  if(!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(workspace)) throw Error('Atividade desconhecida')
  store.sql.exec(`CREATE TABLE IF NOT EXISTS workspace_tabs (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
    revision INTEGER NOT NULL, tabs TEXT NOT NULL, selected TEXT)`)
  const read=():TabStrip=>{
    const row=store.sql.prepare('SELECT * FROM workspace_tabs WHERE workspace_id=?').get(workspace)
    if(row) return {revision:Number(row.revision),tabs:JSON.parse(String(row.tabs)),selected:row.selected as string|null}
    const main=store.sql.prepare("SELECT id FROM chat_sessions WHERE workspace=? AND role='principal'").get(workspace)
    const tabs:WorkspaceTab[]=main ? [{kind:'session',target:{environmentId:store.environmentId,workspaceId:workspace,sessionId:String(main.id)}}] : []
    return {revision:0,tabs,selected:tabs.length ? tabKey(tabs[0]) : null}
  }
  if(request.action==='tabs.read') return read()
  return store.once(request,()=>{
    const current=read(), {revision,tabs,selected}=request.payload
    if(revision!==current.revision) throw Error('A revisão das abas mudou')
    if(!Array.isArray(tabs)) throw Error('Abas inválidas')
    for(const tab of tabs) {
      if(!isRecord(tab) || !isTarget(tab.target) || tab.target.workspaceId!==workspace || tab.target.environmentId!==store.environmentId)
        throw Error('Aba de outra atividade')
      if(tab.kind==='session' || tab.kind==='subagent') {
        if(!store.sql.prepare('SELECT 1 FROM chat_sessions WHERE workspace=? AND id=?').get(workspace,tab.target.sessionId ?? '')) throw Error('Sessão desconhecida')
        if(tab.kind==='subagent' && (typeof tab.toolUseId!=='string' || !tab.toolUseId || tab.toolUseId.length>256 || typeof tab.name!=='string')) throw Error('Aba de subagente inválida')
      } else {
        if(tab.kind==='file') {
          if(typeof tab.path!=='string' || /[\\\0]/.test(tab.path) || tab.path.split('/').some(part=>!part || part==='.' || part==='..' || part.toLowerCase()==='.git')) throw Error('Caminho de aba inválido')
        } else if (!['diff','terminal'].includes(String(tab.kind)) || typeof tab.name!=='string' || typeof tab.path!=='string') throw Error('Tipo de aba inválido')
        if(tab.target.worktreeId || tab.target.projectId) {
          // Retain existing entries when a checkout is unavailable, so it can still be closed.
          if(!current.tabs.some(old=>tabKey(old)===tabKey(tab as WorkspaceTab))) readyCheckout(store,tab.target)
        }
      }
    }
    const keys=tabs.map(tabKey)
    if(new Set(keys).size!==keys.length || (keys.length ? !keys.includes(String(selected)) : selected!==null)) throw Error('Seleção de abas inválida')
    store.sql.prepare(`INSERT INTO workspace_tabs VALUES(?,?,?,?) ON CONFLICT(workspace_id)
      DO UPDATE SET revision=excluded.revision,tabs=excluded.tabs,selected=excluded.selected`)
      .run(workspace,current.revision+1,JSON.stringify(tabs),selected as string|null)
    return {tabs,selected,revision:current.revision+1}
  })
}
