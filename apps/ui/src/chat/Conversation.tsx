import {createTerminal} from '../worktrees/Terminals'
import { modeLabels } from '../sessions/AccessModePicker'
import { useContext, useEffect, useMemo, useState } from 'react'
import { command, type WorkspaceTab, type Event } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { PastTimeline, Timeline, type MarkdownActions } from './Timeline'
import { rewoundParts } from './timeline'
import { QueueCards } from './QueueCards'
import { SubagentStrip } from './SubagentStrip'
import { subagentTab } from './subagents'
import { PendingDock } from './PendingDock'
import { Composer } from './Composer'
import { SessionDefaultsContext } from '../sessions/defaults'
import { ResumeSession } from '../sessions/SessionActions'

function ConnectionError({failure,error,busy,connected,reconnect}:{failure:string;error:string;busy:boolean;connected:boolean;reconnect:()=>void}) {
  const [copied,setCopied]=useState(false)
  const detail=failure.replace(/^Claude Code returned an error result: /,'')
  return <div className="connection-error" role="alert">
    <span className="connection-error-icon"><Icon name="alert"/></span>
    <div>
      <h3>Não foi possível conectar ao Claude Code</h3>
      <p>As mensagens desta conversa continuam salvas no Mirai. Tente reconectar; se o erro voltar, os detalhes abaixo ajudam a investigar.</p>
      <details><summary>Detalhes do erro</summary>
        <pre>{detail}</pre>
        <button type="button" className="connection-copy" onClick={()=>void navigator.clipboard.writeText(detail).then(()=>setCopied(true))}><Icon name="copy"/>{copied ? 'Copiado' : 'Copiar'}</button>
      </details>
      {error && <p className="connection-retry">A nova tentativa também falhou.</p>}
      <button type="button" className="connection-reconnect" disabled={!connected || busy} onClick={reconnect}><Icon name="refresh"/>{busy ? 'Reconectando…' : 'Reconectar'}</button>
    </div>
  </div>
}

/** The session's chat: live timeline, queue and composer; archived sessions are read only. */
export function Conversation({ session, connected, archived, previous, open, otherSessions }: { open:(item:WorkspaceTab)=>void; archived?:boolean; previous?:Event[]; session: Session; otherSessions:Session[]; connected: boolean }) {
  const [resuming,setResuming]=useState(false)
  const job=session.assignment ?? otherSessions.find(s=>s.target.sessionId===session.assignmentSession)?.assignment
  const parentId=session.assignment?.parentId ?? session.assignmentSession
  const limit=otherSessions.find(s=>s.target.sessionId===parentId)?.accessMode
  const available=!job || job.state==='active' || (job.intent==='read' && job.state==='blocked')
  const [languages,setLanguages]=useState<string[]>([])
  useEffect(()=>{
    let active=true
    if(connected && !archived && available)void window.mirai!.command(command('terminal.languages',{environmentId:session.target.environmentId})).then(r=>{
      if(active)setLanguages(r.languages as string[])
    }).catch(()=>{if(active)setLanguages([])})
    else setLanguages([])
    return ()=>{active=false}
  },[session.target.environmentId,connected,archived,available])
  const markdown:MarkdownActions={languages,
    runCommand: async (content,intent)=>open(await createTerminal(session.target,false,{command:content,intent})),
    onFile: async href=>open(await window.mirai!.command(command('files.resolveLink',session.target,{href})) as WorkspaceTab)}
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { toolCalls } = useContext(SessionDefaultsContext)
  const failure = archived ? undefined : session.failure
  const conversations = useMemo(()=>{
    const byConversation=new Map<string,Event[]>()
    for (const event of previous ?? []) {
      const id=event.target.conversationId ?? ''
      byConversation.set(id,[...byConversation.get(id) ?? [],event])
    }
    return [...byConversation]
  },[previous])
  // Turns taken out by "Voltar até aqui" stay readable beside the earlier conversations.
  const rewound = useMemo(()=>rewoundParts(session.events),[session.events])
  async function sessionAction(action: string) {
    setBusy(true); setError('')
    try { await window.mirai!.command(command(action,session.target)) }
    catch (err) {setError(String(err))} finally {setBusy(false)}
  }
  const cwd=session.cwd ?? ''
  return <section className="conversation-body" aria-label="Conversa">
    {!archived && session.showPreviousConversations && !session.historyAllowed && <div className="review">
      <button type="button" disabled={!connected || busy} onClick={()=>void sessionAction('chat.allowHistory')}>Permitir leitura das conversas anteriores</button>
    </div>}
    <Timeline conversation={session.target.conversationId ?? session.key} events={session.events} cwd={cwd} target={session.target} markdown={markdown} readOnly={archived} toolCalls={toolCalls}
      running={session.running} onOpen={available ? target=>open({kind:'session',target}) : undefined}
      empty={!failure && <div className="chat-start"><span className="chat-symbol"><Icon name="chat"/></span><h3>Nenhuma mensagem nesta conversa.</h3></div>}/>
    {failure && <div className="conversation-alert"><ConnectionError failure={failure} error={error} busy={busy} connected={connected} reconnect={()=>void sessionAction('chat.reconnect')}/></div>}
    {!!(conversations.length || rewound.length) && <details className="previous-conversations"><summary>Conversas anteriores</summary>
      {conversations.map(([id,events])=><PastTimeline key={id} events={events} cwd={cwd} target={{...session.target,conversationId:id}} markdown={markdown} toolCalls={toolCalls}/>)}
      {rewound.map((events,i)=><PastTimeline key={`rewound:${events[0]?.sequence ?? i}`} events={events} cwd={cwd} target={session.target} markdown={markdown} toolCalls={toolCalls}/>)}
    </details>}
    {!archived && <>
      {!available && session.question && <p>Esta atribuição já terminou. A resposta à pergunta pendente será guardada no histórico.</p>}
      <SubagentStrip session={session} open={task=>{ const tab=subagentTab(task); if(tab) open(tab) }}/>
      <QueueCards session={session} connected={connected}/>
      <PendingDock session={session}/>
      <Composer session={session} limit={limit} connected={connected} available={available && !failure} onResume={()=>setResuming(true)}/>
      {resuming && <ResumeSession sessions={otherSessions} close={()=>setResuming(false)} open={target=>open({kind:'session',target})}/>}
    </>}
    {archived && <p className="composer-mode archived-mode"><Icon name="terminal"/><output aria-label="Modo de acesso da sessão">{modeLabels[session.accessMode]}</output></p>}
  </section>
}
