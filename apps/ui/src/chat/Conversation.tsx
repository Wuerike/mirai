import {Handoff} from './Handoff'
import {providerNames} from '@mirai/contracts'
import {createTerminal} from '../worktrees/Terminals'
import { modeLabels } from '../sessions/AccessModePicker'
import { useContext, useEffect, useMemo, useState } from 'react'
import { command, type WorkspaceTab, type Event } from '@mirai/contracts'
import { Icon } from '../Icon'
import type { Session } from '../navigation'
import { PastTimeline, Timeline, type MarkdownActions } from './TimelineView'
import { rewoundParts } from './timeline'
import { QueueCards } from './QueueCards'
import { SubagentStrip } from './SubagentStrip'
import { subagentTab } from './subagents'
import { PendingDock } from './PendingDock'
import { usePendingMessages } from './pending'
import { Composer } from './Composer'
import { SessionDefaultsContext } from '../sessions/defaults'
import { ResumeSession, TitleSuggestion } from '../sessions/SessionActions'
import { Notice } from '../ui/Page'
import { errorText } from '../ui/useAction'

function ConnectionError({agent,failure,error,busy,connected,reconnect}:{agent:string;failure:string;error:string;busy:boolean;connected:boolean;reconnect:()=>void}) {
  const [copied,setCopied]=useState(false)
  const detail=failure.replace(/^Claude Code returned an error result: /,'')
  return <Notice tone="warn" className="connection-error" role="alert" label={'Falha de conexão com '+agent} actions={
    <button type="button" className="primary" disabled={!connected || busy} onClick={reconnect}><Icon name="refresh"/>{busy ? 'Reconectando…' : 'Reconectar'}</button>}>
    <h2 className="notice-title"><Icon name="alert"/>Não foi possível conectar a {agent}</h2>
    <p>{/login|sign[ -]?in|authenticat|autentica/i.test(detail)?agent+' precisa de login.':agent+' está indisponível neste ambiente.'} As mensagens desta conversa continuam salvas no Mirai.</p>
    <details><summary>Detalhes do erro</summary>
      <pre>{detail}</pre>
      <button type="button" className="ghost-button" onClick={()=>void navigator.clipboard.writeText(detail).then(()=>setCopied(true))}><Icon name={copied ? 'check' : 'copy'}/>{copied ? 'Copiado' : 'Copiar'}</button>
    </details>
    {error && <p className="attention-text">A nova tentativa também falhou: {error}</p>}
  </Notice>
}

/** What an empty conversation teaches: how to call commands, mention files and attach images. */
function ChatStart() {
  return <div className="chat-start">
    <h2>Comece a conversa</h2>
    <dl className="chat-tips">
      <div><dt><kbd>/</kbd></dt><dd>Comandos da conversa, como <code>/resume</code></dd></div>
      <div><dt><kbd>@</kbd></dt><dd>Menciona um arquivo da atividade</dd></div>
      <div><dt><kbd>Ctrl</kbd>+<kbd>V</kbd></dt><dd>Cola imagens; arrastar também funciona</dd></div>
      <div><dt><kbd>Shift</kbd>+<kbd>Enter</kbd></dt><dd>Quebra a linha sem enviar</dd></div>
    </dl>
  </div>
}

/** The session's chat: live timeline, queue and composer; archived sessions are read only. */
export function Conversation({ session, connected, archived, previous, open, otherSessions }: { open:(item:WorkspaceTab)=>void; archived?:boolean; previous?:Event[]; session: Session; otherSessions:Session[]; connected: boolean }) {
  const messages = usePendingMessages(session.target.conversationId ?? session.key, session.events)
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
    onFile: async (href,worktreeId)=>open(await window.mirai!.command(command('files.resolveLink',worktreeId ? {...session.target,worktreeId} : session.target,{href})) as WorkspaceTab)}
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
    catch (err) {setError(errorText(err))} finally {setBusy(false)}
  }
  const cwd=session.cwd ?? ''
  return <section className="conversation-body" aria-label="Conversa">
    {!archived && session.showPreviousConversations && !session.historyAllowed && <Notice tone="warn" className="chat-notice" actions={
      <button type="button" disabled={!connected || busy} onClick={()=>void sessionAction('chat.allowHistory')}>Permitir leitura</button>}>
      <p>O agente ainda não lê as conversas anteriores desta sessão.</p>
    </Notice>}
    {!archived && session.titleSuggestion && <TitleSuggestion key={session.key} session={session} connected={connected}/>}
    {!archived && !session.events.some(e=>e.kind==='chat.message'||e.kind==='turn.started') && <label>Agente <select aria-label="Agente da conversa" value={session.provider??'claude'} disabled={!connected||busy}
      onChange={async e=>{setBusy(true);setError('');try{await window.mirai!.command(command('session.selectProvider',session.target,{provider:e.target.value}))}catch(err){setError(errorText(err))}finally{setBusy(false)}}}>
      {Object.entries(providerNames).map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>}
    {!archived && session.events.some(e=>e.kind==='chat.message'||e.kind==='turn.started') && <Handoff session={session} connected={connected&&available}/>}
    <Timeline conversation={session.target.conversationId ?? session.key} events={messages} cwd={cwd} target={session.target} markdown={markdown} readOnly={archived} toolCalls={toolCalls}
      running={session.running} onOpen={available ? target=>open({kind:'session',target}) : undefined}
      empty={!failure && (archived ? <p className="chat-start">Nenhuma mensagem nesta conversa.</p> : <ChatStart/>)}/>
    {failure && <div className="conversation-alert"><ConnectionError agent={providerNames[session.provider??'claude']} failure={failure} error={error} busy={busy} connected={connected} reconnect={()=>void sessionAction('chat.reconnect')}/></div>}
    {!!(conversations.length || rewound.length) && <details className="previous-conversations"><summary>Conversas anteriores</summary>
      {conversations.map(([id,events])=><PastTimeline key={id} events={events} cwd={cwd} target={{...session.target,conversationId:id}} markdown={markdown} toolCalls={toolCalls}/>)}
      {rewound.map((events,i)=><PastTimeline key={`rewound:${events[0]?.sequence ?? i}`} events={events} cwd={cwd} target={session.target} markdown={markdown} toolCalls={toolCalls}/>)}
    </details>}
    {!archived && <>
      {!available && session.question && <p className="chat-note">Esta atribuição já terminou. A resposta à pergunta pendente será guardada no histórico.</p>}
      <SubagentStrip session={session} open={task=>{ const tab=subagentTab(task); if(tab) open(tab) }}/>
      <QueueCards session={session} connected={connected}/>
      <PendingDock session={session}/>
      <Composer session={session} limit={limit} connected={connected} available={available && !failure} onResume={()=>setResuming(true)}/>
      {resuming && <ResumeSession sessions={otherSessions} close={()=>setResuming(false)} open={target=>open({kind:'session',target})}/>}
    </>}
    {archived && <p className="composer-mode archived-mode"><Icon name="shield"/><output aria-label="Modo de acesso da sessão">{modeLabels[session.accessMode]}</output></p>}
  </section>
}
