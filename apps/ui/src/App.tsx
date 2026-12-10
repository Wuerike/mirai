import { useMemo, useState } from 'react'
import { projectSessions, sessionKey, useEnvironments } from './navigation'
import { DeliveryReview } from './chat/DeliveryReview'
import { Conversation, OpenChat } from './chat/Conversation'
import { command, type Event, type Target } from '@mirai/contracts'
import { Catalog } from './projects/Catalog'
import { WorkspaceForm, WorkspaceDetails, projectActivities } from './workspaces/WorkspaceForm'
import { WorkspaceProjects } from './worktrees/ProjectRow'
import { FileView } from './files/FileView'
import { Tools, type WorkspaceItem } from './worktrees/Tools'
import { AssignmentPanel, AssignmentSummary } from './delegations/AssignmentPanel'
import { GlobalChats, GlobalActivity } from './globals/GlobalChats'
import { ArchivePanel } from './lifecycle/ArchivePanel'
import './app.css'

export function App() {
  const { environments, loading } = useEnvironments()
  const [review,setReview] = useState<{sequence:number;approved:Target}>()
  const [selected, select] = useState<string>()
  const [document, setDocument] = useState<WorkspaceItem>()
  const [opening, setOpening] = useState(false)
  const [panel, setPanel] = useState<'catalog'|'activity'>()
  const [environment, setEnvironment] = useState('')
  const available = environments.filter(env => env.connected)
  const chosen = available.find(env => env.id === environment) ?? available[0]
  const sessions = useMemo(() => environments.flatMap(env => projectSessions(env.events)), [environments])
  const restored = useMemo(()=>environments.flatMap(env=>env.events.filter(e=>e.kind==='navigation.selected'))
    .sort((a,b)=>Number(b.payload.time)-Number(a.payload.time) || b.sequence-a.sequence)[0],[environments])
  const current = sessions.find(session => session.key === (selected ?? (restored && sessionKey(restored.target)))) ?? sessions[0]
  function navigate(target:Target) {
    setReview(undefined);setDocument(undefined);select(sessionKey(target));setPanel(undefined);setOpening(false)
    if (target.conversationId) void window.mirai!.command(command('navigation.select',target)).catch(err=>console.error(String(err)))
  }
  const activities = useMemo(()=>environments.flatMap(env=>projectActivities(env.events)),[environments])
  const activity = activities.find(a=>a.id===current?.target.workspaceId && a.target.environmentId===current.target.environmentId)
  const activeDocument = document?.target.workspaceId===activity?.id && document?.target.environmentId===activity?.target.environmentId ? document : undefined
  const visibleSessions = activity ? sessions.filter(s=>s.target.workspaceId===activity.id && s.target.environmentId===activity.target.environmentId) : sessions
  const connected = environments.some(env => env.connected)
  const waiting = loading || environments.some(env => env.connected === undefined)
  const currentEnv = environments.find(env => env.id === current?.target.environmentId)
  function openPanel(value:'catalog'|'activity') {
    setEnvironment(currentEnv?.id ?? available[0]?.id ?? '')
    setPanel(value)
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
  return <div className="shell">
    <aside className="sidebar">
      <header className="brand"><span className="brand-mark" aria-hidden="true" /><h1>Mirai</h1></header>
      <nav aria-label="Conversas">
        <button type="button" disabled={!connected} onClick={() => openPanel('catalog')}>Projetos e grupos</button>
        <button type="button" disabled={!connected} onClick={() => openPanel('activity')}>Nova atividade</button>
        <GlobalChats environments={available} sessions={sessions.filter(s=>s.role==='global')} current={current?.key} onOpen={navigate}/>
        {activities.length>0 && <h2>Atividades</h2>}
        {activities.map(a=><button type="button" key={sessionKey(a.target)}
          onClick={()=>navigate(a.target)}>{a.title}{a.archived && ' · Arquivada'}{environments.length>1 && ' · '+environments.find(env=>env.id===a.target.environmentId)?.label}</button>)}
        {activity && !panel && !opening && <WorkspaceProjects key={sessionKey(activity.target)} activity={activity} onOpen={setDocument} onChat={navigate}
          revision={currentEnv?.events.findLast(e=>e.target.workspaceId===activity.id && e.kind.startsWith('worktree.'))?.sequence ?? 0}/>}
        {activity && !panel && !opening && <ArchivePanel key={"archive-"+sessionKey(activity.target)} activity={activity}
          revision={currentEnv?.events.findLast(e=>e.target.workspaceId===activity.id && e.kind==='memory.updated')?.sequence ?? 0}/>}
        <h2>Conversas</h2>
        {visibleSessions.filter(s=>s.role!=='global').map(session => <div key={session.key}><button type="button" 
          aria-current={!activeDocument && session.key === current?.key ? 'page' : undefined}
          onClick={() => navigate(session.target)}>
          <span className="session-mark" aria-hidden="true" />{session.title}
        </button><AssignmentSummary session={session}/></div>)}
        {sessions.length > 0 && <button type="button" onClick={() => {setPanel(undefined); setOpening(true)}}>Abrir outra conversa</button>}
        {reviews.map(event => <button type="button" key={event.operationId} onClick={() => openReview(event)}>Conferir na principal</button>)}
      </nav>
      <footer>
        {environments.length ? environments.map(env => <div className="environment" key={env.id}>
          <span className={'status-dot' + (env.connected ? ' online' : '')} />
          <span>{env.label}</span>
          <small>{env.connected === undefined ? 'Conectando' : env.connected ? 'Conectado' : 'Desconectado'}</small>
        </div>) : <span>{loading ? 'Conectando…' : 'Sem conexão'}</span>}
      </footer>
    </aside>
    <main>
      {panel && chosen ? <>
        {available.length > 1 && <label>Ambiente<select value={chosen.id} onChange={e => setEnvironment(e.target.value)}>
          {available.map(env => <option key={env.id} value={env.id}>{env.label}</option>)}</select></label>}
        {panel === 'catalog' ? <Catalog key={chosen.id} environmentId={chosen.id} label={chosen.label}/> :
          <WorkspaceForm key={chosen.id} environmentId={chosen.id} activities={activities.filter(a=>a.target.environmentId===chosen.id)}
            onOpen={navigate}/>}
      </> : activeDocument && !opening ? (activeDocument.kind === 'file' ? <FileView key={JSON.stringify(activeDocument)} file={activeDocument}/> :
        <Tools key={JSON.stringify(activeDocument)} item={activeDocument}/>) : current && !opening ? <>
        <header className="conversation-header">
          <div className="path">{currentEnv?.label}{(current.cwd || current.target.workspaceId) && ` / ${current.cwd || current.target.workspaceId}`}</div>
          {activity && <WorkspaceDetails key={activity.id} activity={activity}/>}
          <h2>{current.title}</h2>
          <output aria-label="Provedor da sessão">{current.provider==='claude' ? 'Claude Code' : 'Codex'}</output>
          {currentEnv?.connected === false && <p role="status">Serviço desconectado</p>}
        </header>
        {current.assignment && <AssignmentPanel archived={activity?.archived} key={current.key} session={current} onOpen={navigate}/>}
        {current.role==='principal' && visibleSessions.filter(s=>s.target.workspaceId===current.target.workspaceId && s.target.environmentId===current.target.environmentId && s.conflict)
          .map(s=><AssignmentPanel archived={activity?.archived} key={s.key} session={s} onOpen={navigate} own={false}/>)}
        {current.role==='global' && <GlobalActivity key={current.key} onOpen={navigate}
          event={currentEnv?.events.findLast(e=>e.kind==='global.created' && e.target.conversationId===current.target.conversationId)}/>}
        {reviewing && review && !activity?.archived ? <DeliveryReview key={reviewing.sequence} delivery={reviewing} approved={review.approved}
          current={current.target} connected={!!currentEnv?.connected} onRefresh={()=>openReview(reviewing)}
          messages={currentEnv?.events.filter(e=>e.kind==='chat.message' && sessionKey(e.target)===current.key &&
            e.target.conversationId===reviewing.target.conversationId) ?? []} /> : <Conversation key={current.target.conversationId ?? current.key} session={current} connected={!!currentEnv?.connected} archived={activity?.archived}
          previousMessages={activity?.archived && current.previous ? currentEnv?.events.filter(e=>e.kind==='chat.message' &&
            e.target.sessionId===current.target.sessionId && e.target.conversationId!==current.target.conversationId) : undefined} />}
      </> : <section className="empty-state">
        <h2>{waiting ? 'Conectando…' : connected ? opening ? 'Abrir conversa' : 'Nenhuma conversa' : 'Serviço desconectado'}</h2>
        {connected && <OpenChat environments={environments} onOpen={navigate} />}
      </section>}
    </main>
  </div>
}
