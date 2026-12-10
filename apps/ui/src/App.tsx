import { stripKey, useTabStrips } from './tabs/useTabStrips'
import { tabTitle, WorkspaceTabs } from './tabs/WorkspaceTabs'
import { useEffect, useMemo, useState } from 'react'
import { projectSessions, sessionKey, useEnvironments } from './navigation'
import { DeliveryReview } from './chat/DeliveryReview'
import { Conversation, OpenChat } from './chat/Conversation'
import { command, tabKey, type WorkspaceTab, type Event, type Target } from '@mirai/contracts'
import { Catalog } from './projects/Catalog'
import { ActivityButton } from './workspaces/ActivityButton'
import { WorkspaceForm, WorkspaceDetails, projectActivities, type Activity } from './workspaces/WorkspaceForm'
import { WorkspaceProjects } from './worktrees/ProjectRow'
import { FileView } from './files/FileView'
import { Terminals } from './worktrees/Terminals'
import { Tools } from './worktrees/Tools'
import { AssignmentPanel, AssignmentSummary } from './delegations/AssignmentPanel'
import { GlobalChats, GlobalActivity } from './globals/GlobalChats'
import { ArchivePanel } from './lifecycle/ArchivePanel'
import { Icon } from './Icon'
import { SessionDefaultsContext, readSessionDefaults } from './sessions/defaults'
import { SessionDialog } from './sessions/SessionDialog'
import './app.css'

export function App() {
  const [defaults, setDefaults] = useState(readSessionDefaults)
  const [sessionDialog, setSessionDialog] = useState<'settings'|'global'>()
  const [compact, setCompact] = useState(() => window.innerWidth <= 1040)
  const [drawer, setDrawer] = useState<'navigation'|'explorer'>()
  const [explorerPinned, setExplorerPinned] = useState(true)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1040px)')
    const mobile = window.matchMedia('(max-width: 720px)')
    const update = () => { setCompact(media.matches); setDrawer(undefined) }
    media.addEventListener('change', update)
    mobile.addEventListener('change', update)
    return () => { media.removeEventListener('change', update); mobile.removeEventListener('change', update) }
  }, [])
  useEffect(() => {
    if (!drawer) return
    const opener = window.document.activeElement
    const container = window.document.getElementById(drawer === 'navigation' ? 'workspace-navigation' : 'workspace-explorer')
    container?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open]')) setDrawer(undefined)
    }
    window.addEventListener('keydown', dismiss)
    return () => {
      window.removeEventListener('keydown', dismiss)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [drawer])
  const { environments, loading } = useEnvironments()
  const [review,setReview] = useState<{sequence:number;approved:Target}>()
  const [selected, select] = useState<string>()
  const {strips,update,error:tabError}=useTabStrips()
  const [archives,setArchives]=useState(false)
  const [opening, setOpening] = useState(false)
  const [template,setTemplate]=useState<Activity>()
  const [panel, setPanel] = useState<'catalog'|'activity'>()
  const [environment, setEnvironment] = useState('')
  const available = environments.filter(env => env.connected)
  const chosen = available.find(env => env.id === environment) ?? available[0]
  const sessions = useMemo(() => environments.flatMap(env => projectSessions(env.events)), [environments])
  const restored = useMemo(()=>environments.flatMap(env=>env.events.filter(e=>e.kind==='navigation.selected'))
    .sort((a,b)=>Number(b.payload.time)-Number(a.payload.time) || b.sequence-a.sequence)[0],[environments])
  const source = sessions.find(session => session.key === (selected ?? (restored && sessionKey(restored.target)))) ?? sessions[0]
  function navigate(target:Target, visit=false) {
    if((activities.some(a=>a.id===target.workspaceId && a.target.environmentId===target.environmentId) || !target.workspaceId) && !visit)
      void update(target,{open:{kind:'session',target}})
    setDrawer(undefined);setReview(undefined);select(sessionKey(target));setPanel(undefined);setOpening(false)
    if (target.conversationId) void window.mirai!.command(command('navigation.select',target)).catch(err=>console.error(String(err)))
  }
  const activities = useMemo(()=>environments.flatMap(env=>projectActivities(env.events)),[environments])
  const activity = activities.find(a=>a.id===source?.target.workspaceId && a.target.environmentId===source.target.environmentId)
  const scope=activity?.target ?? (source?.role==='global' ? source.target : undefined)
  const scopeId=scope && stripKey(scope)
  const strip=scopeId ? strips[scopeId] : undefined
  const tab=strip?.tabs.find(t=>tabKey(t)===strip.selected)
  const current=tab?.kind==='session' ? sessions.find(s=>s.key===sessionKey(tab.target)) ?? source : source
  const activeDocument=tab && tab.kind!=='session' ? tab : undefined
  const noTab=!!strip && !tab
  const scopeConnected=environments.find(e=>e.id===scope?.environmentId)?.connected
  useEffect(()=>{
    if(scope && scopeConnected)void update(scope)
  },[scope,scopeConnected,update])
  function openTab(item:WorkspaceTab){
    setDrawer(undefined); setReview(undefined)
    if(item.kind==='session'){
      const session=sessions.find(s=>s.key===sessionKey(item.target))
      if(session)navigate(session.target)
    }else if(scope){
      if(item.kind==='terminal' && tabKey(item)===strip?.selected)
        window.document.querySelector<HTMLTextAreaElement>('.terminal-host textarea')?.focus()
      void update(scope,{open:item})
    }
  }
  const visibleSessions = activity ? sessions.filter(s=>s.target.workspaceId===activity.id && s.target.environmentId===activity.target.environmentId) : sessions
  const connected = environments.some(env => env.connected)
  const waiting = loading || environments.some(env => env.connected === undefined)
  const currentEnv = environments.find(env => env.id === current?.target.environmentId)
  function openPanel(value:'catalog'|'activity',origin?:Activity) {
    setTemplate(origin)
    setEnvironment(origin?.target.environmentId ?? (value === 'activity' ? defaults.environmentId || currentEnv?.id || '' : currentEnv?.id ?? ''))
    setDrawer(undefined);setPanel(value)
  }
  const uncertain = new Map<string, Event>()
  for (const env of environments) for (const event of env.events) {
    if (!event.kind.startsWith('delivery.')) continue
    const id = JSON.stringify([env.id,event.payload.delegationId])
    if (event.kind === 'delivery.uncertain') uncertain.set(id,event)
    if (event.kind === 'delivery.delivered' || event.kind === 'delivery.queued') uncertain.delete(id)
  }
  const reviews = [...uncertain.values()]
  const reviewing = reviews.find(e=>e.sequence===review?.sequence && sessionKey(e.target)===current?.key)
  function openReview(event:Event) {
    const principal = sessions.find(s=>s.key===sessionKey(event.target))
    if (!principal) return
    navigate(principal.target)
    setReview({sequence:event.sequence,approved:principal.target})
  }
  const exploring = !!activity && !panel && !opening
  const explorerVisible = exploring && (compact ? drawer === 'explorer' : explorerPinned)
  const showChat = !panel && !opening && !activeDocument && !noTab && !!current
  const showSession = showChat && current?.key
  function toggleExplorer() {
    if (compact) setDrawer(drawer === 'explorer' ? undefined : 'explorer')
    else setExplorerPinned(!explorerPinned)
  }
  return <SessionDefaultsContext.Provider value={defaults}><div className={'shell' + (explorerVisible ? ' with-explorer' : '') + (drawer === 'navigation' ? ' nav-open' : '')}>
    <aside className="sidebar" id="workspace-navigation" inert={compact && drawer==='explorer'} aria-label="Navegação">
      <header className="brand"><span className="brand-mark" aria-hidden="true" /><h1>Mirai</h1></header>
      <nav aria-label="Conversas">
        <div className="nav-actions">
          <button type="button" className="new-activity" aria-current={panel==='activity' ? 'page' : undefined} disabled={!connected} onClick={() => openPanel('activity')}><Icon name="add"/>Nova atividade</button>
          <button type="button" aria-current={panel==='catalog' ? 'page' : undefined} disabled={!connected} onClick={() => openPanel('catalog')}><Icon name="layers"/>Projetos e grupos</button>
        </div>
        <section className="nav-group" aria-label="Atividades"><h2>Atividades</h2>
        {!activities.some(a=>!a.archived) && <p className="nav-empty">Nenhuma atividade</p>}
        {activities.filter(a=>!a.archived).map(a=><ActivityButton key={sessionKey(a.target)} activity={a} active={exploring && activity===a}
          label={a.title+(a.archived?' · Arquivada':'')+(environments.length>1?' · '+environments.find(env=>env.id===a.target.environmentId)?.label:'')}
          connected={!!environments.find(env=>env.id===a.target.environmentId)?.connected} visit={()=>navigate(a.target,true)} reuse={()=>openPanel('activity',a)}/>)}</section>
        <button type="button" aria-expanded={archives} onClick={()=>setArchives(!archives)}><Icon name="folder"/>Arquivadas</button>
        {archives && <section className="nav-group" aria-label="Atividades arquivadas">
          {!activities.some(a=>a.archived) && <p className="nav-empty">Nenhuma atividade arquivada</p>}
          {activities.filter(a=>a.archived).map(a=><div key={sessionKey(a.target)}>
            <button type="button" onClick={()=>navigate(a.target,true)}><Icon name="folder"/>{a.title}{environments.length>1 && ' · '+environments.find(env=>env.id===a.target.environmentId)?.label}</button>
            {a.expiresAt && <small>Excluir em <time dateTime={new Date(a.expiresAt).toISOString()}>{new Date(a.expiresAt).toLocaleString('pt-BR')}</time></small>}
          </div>)}</section>}
        {visibleSessions.some(s=>s.role!=='global') && <section className="nav-group"><h2>Conversas</h2>
        {visibleSessions.filter(s=>s.role!=='global').map(session => <div key={session.key}><button type="button"
          aria-current={session.key === showSession ? 'page' : undefined}
          onClick={() => navigate(session.target)}><Icon name="chat"/><span>{session.title}</span>
        </button><AssignmentSummary session={session}/></div>)}</section>}
        {sessions.length > 0 && <button type="button" onClick={() => {setDrawer(undefined); setPanel(undefined); setOpening(true)}}><Icon name="add"/>Abrir outra conversa</button>}
        {reviews.map(event => <button type="button" key={event.operationId} onClick={() => openReview(event)}>Conferir na principal</button>)}
        <GlobalChats onCreate={()=>setSessionDialog('global')} environments={environments} sessions={sessions.filter(s=>s.role==='global')} current={showSession || undefined} onOpen={navigate}/>
      </nav>
      <button className="settings-link" type="button" aria-haspopup="dialog" onClick={()=>setSessionDialog('settings')}><Icon name="settings"/>Configurações</button>
    </aside>
    <header className="workspace-bar">
      <button type="button" className="nav-toggle icon-button" aria-label="Navegação" aria-expanded={drawer==='navigation'} aria-controls="workspace-navigation" onClick={()=>setDrawer(drawer==='navigation'?undefined:'navigation')}><Icon name="menu"/></button>
      <nav className="breadcrumbs" aria-label="Caminho de navegação">
        <span>{(panel ? chosen?.label : currentEnv?.label) ?? available[0]?.label ?? 'Mirai'}</span>
        {panel ? <h2>{panel==='catalog' ? 'Projetos e grupos' : 'Nova atividade'}</h2> :
          opening ? <strong>Abrir conversa</strong> : <>
            {activity && <><span>Atividades</span><WorkspaceDetails key={sessionKey(activity.target)} activity={activity}/></>}
            {current?.role==='global' && <span>Globais</span>}
            {!noTab && <h2>{activeDocument ? tabTitle(activeDocument,sessions) : current?.title ?? 'Workspace'}</h2>}
          </>}
      </nav>
      {showChat && current && <output className="session-provider" aria-label="Provedor da sessão">{current.provider==='claude' ? 'Claude Code' : 'Codex'}</output>}
      {exploring && <button type="button" className="explorer-toggle" aria-expanded={explorerVisible} aria-controls="workspace-explorer" onClick={toggleExplorer}><Icon name="panel"/>Explorador</button>}
    </header>
    <main id="workspace-main" inert={compact && !!drawer} className={showChat ? 'chat-view' : undefined}>
      {scope && strip && !panel && !opening && <WorkspaceTabs key={scopeId} target={scope} strip={strip}
        sessions={activity ? visibleSessions : sessions.filter(s=>s.role==='global')} open={openTab} close={id=>void update(scope,{close:id})}/>}
      {environments.filter(env=>env.error).map(env=><p key={env.id} role="status">{env.label} · {env.error}</p>)}
      {tabError && <p role="alert">{tabError}</p>}
      {panel && chosen ? <>
        {panel === 'catalog' && available.length > 1 && <label>Ambiente<select value={chosen.id} onChange={e => setEnvironment(e.target.value)}>
          {available.map(env => <option key={env.id} value={env.id}>{env.label}</option>)}</select></label>}
        {panel === 'catalog' ? <Catalog key={chosen.id} environmentId={chosen.id} label={chosen.label}/> :
          <WorkspaceForm key={template ? sessionKey(template.target) : 'new'} environmentId={chosen.id} environments={available} onEnvironment={setEnvironment} origin={template} cancel={()=>template && navigate(template.target,true)}
            onOpen={navigate}/>}
      </> : activeDocument && !opening ? (activeDocument.kind === 'file' ? <FileView key={JSON.stringify(activeDocument)} file={activeDocument}/> :
        <Tools key={JSON.stringify(activeDocument)} item={activeDocument}/>) : noTab && !opening ? null : current && !opening ? <>
        {currentEnv?.connected === false && <p role="status">Serviço desconectado</p>}
        {current.assignment && <AssignmentPanel archived={activity?.archived} key={current.key} session={current} onOpen={navigate}/>}
        {current.role==='principal' && visibleSessions.filter(s=>s.target.workspaceId===current.target.workspaceId && s.target.environmentId===current.target.environmentId && s.conflict)
          .map(s=><AssignmentPanel archived={activity?.archived} key={s.key} session={s} onOpen={navigate} own={false}/>)}
        {current.role==='global' && <GlobalActivity key={current.key} onOpen={navigate}
          event={currentEnv?.events.findLast(e=>e.kind==='global.created' && e.target.conversationId===current.target.conversationId)}/>}
        {reviewing && review && !activity?.archived ? <DeliveryReview key={reviewing.sequence} delivery={reviewing} approved={review.approved}
          current={current.target} connected={!!currentEnv?.connected} onRefresh={()=>openReview(reviewing)}
          messages={currentEnv?.events.filter(e=>e.kind==='chat.message' && sessionKey(e.target)===current.key &&
            e.target.conversationId===reviewing.target.conversationId) ?? []} /> : <Conversation open={openTab} key={current.target.conversationId ?? current.key} session={current} connected={!!currentEnv?.connected} archived={activity?.archived}
          previousMessages={activity?.archived && current.previous ? currentEnv?.events.filter(e=>e.kind==='chat.message' &&
            e.target.sessionId===current.target.sessionId && e.target.conversationId!==current.target.conversationId) : undefined} />}
        {current.cwd && <details className="resource-location" key={"location-"+current.key}><summary>Local da sessão</summary><code className="path">{current.cwd}</code></details>}
      </> : <section className="empty-state">
        <div className="empty-intro"><Icon name="terminal"/>
        <h2>{waiting ? 'Conectando…' : connected ? opening ? 'Abrir conversa' : 'Nenhuma conversa' : 'Serviço desconectado'}</h2>
        {connected && <p>Abra uma pasta para iniciar uma conversa com o agente de sua escolha.</p>}</div>
        {connected && <OpenChat environments={environments} onOpen={navigate} />}
      </section>}
    </main>
    {exploring && <aside id="workspace-explorer" aria-label="Explorador da atividade" className="explorer" hidden={!explorerVisible}>
      <header className="explorer-heading"><Icon name="panel"/><strong>Explorador</strong><button type="button" aria-label="Recolher explorador" className="icon-button" onClick={toggleExplorer}><Icon name="close"/></button></header>
      <div className="explorer-content">
        <WorkspaceProjects key={sessionKey(activity.target)} activity={activity} onOpen={openTab} onChat={navigate}
          revision={currentEnv?.events.findLast(e=>e.target.workspaceId===activity.id && e.kind.startsWith('worktree.'))?.sequence ?? 0}/>
        <Terminals key={'terminals-'+sessionKey(activity.target)} target={activity.target} open={openTab} close={key=>void update(activity.target,{close:key})}/>
        <ArchivePanel key={'archive-'+sessionKey(activity.target)} activity={activity}
          revision={currentEnv?.events.findLast(e=>e.target.workspaceId===activity.id && e.kind==='memory.updated')?.sequence ?? 0}/>
      </div>
    </aside>}
    {compact && drawer && <button type="button" className="drawer-backdrop" aria-label="Fechar painel" onClick={()=>setDrawer(undefined)}/>}
    <footer className="status-bar"><Icon name="terminal"/>{environments.length ? environments.map(env => <div className="environment" key={env.id}>
      <span className={'status-dot' + (env.connected ? ' online' : '')} /><strong>{env.label}</strong>
      <span>{env.connected === undefined ? 'Conectando' : env.connected ? 'Conectado' : 'Desconectado'}</span>
    </div>) : <span>{loading ? 'Conectando…' : 'Sem conexão'}</span>}</footer>
    {sessionDialog && <SessionDialog key={sessionDialog} environments={environments} close={()=>setSessionDialog(undefined)}
      action={sessionDialog==='settings' ? {kind:'settings',onSave:setDefaults} : {kind:'global',onOpen:navigate}}/>}
  </div></SessionDefaultsContext.Provider>
}
