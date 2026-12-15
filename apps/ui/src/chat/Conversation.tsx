import { t } from '../settings/text'
import {providerNames} from '@mirai/contracts'
import {createTerminal} from '../worktrees/Terminals'
import { modeLabels } from '../sessions/AccessModePicker'
import { useContext, useEffect, useMemo, useState } from 'react'
import { command, type WorkspaceTab, type Event, type AgentInventoryState } from '@mirai/contracts'
import { Icon } from '../Icon'
import { sessionEffectiveAccess, type Session } from '../navigation'
import { PastTimeline, Timeline, type MarkdownActions } from './TimelineView'
import { rewoundParts } from './timeline'
import { QueueCards } from './QueueCards'
import { SubagentStrip } from './SubagentStrip'
import { subagentTab } from './subagents'
import { PendingDock } from './PendingDock'
import { usePendingMessages } from './pending'
import { Composer } from './Composer'
import { composerKey } from './composerTarget'
import { SessionDefaultsContext } from '../sessions/defaults'
import { ResumeSession } from '../sessions/SessionActions'
import { Notice } from '../ui/Page'
import { errorText } from '../ui/useAction'

function ConnectionError({agent,failure,error,busy,connected,reconnect}:{agent:string;failure:string;error:string;busy:boolean;connected:boolean;reconnect:()=>void}) {
  const [copied,setCopied]=useState(false)
  const detail=failure
  return <Notice tone="warn" className="connection-error" role="alert" label={t('connectionFailurePrefix')+agent} actions={
    <button type="button" className="primary" disabled={!connected || busy} onClick={reconnect}><Icon name="refresh"/>{busy ? t('reconnecting') : t('reconnect')}</button>}>
    <h2 className="notice-title"><Icon name="alert"/>{t('couldNotConnectPrefix')} {agent}</h2>
    <p>{/login|sign[ -]?in|authenticat|autentica/i.test(detail)?agent+t('signInRequiredSuffix'):agent+t('providerUnavailableSuffix')} {t('savedConversationHint')}</p>
    <details><summary>{t('errorDetails')}</summary>
      <pre>{detail}</pre>
      <button type="button" className="ghost-button" onClick={()=>void navigator.clipboard.writeText(detail).then(()=>setCopied(true))}><Icon name={copied ? 'check' : 'copy'}/>{copied ? t('copied') : t('copy')}</button>
    </details>
    {error && <p className="attention-text">{t('theRetryAlsoFailed')} {error}</p>}
  </Notice>
}

/** What an empty conversation teaches: how to call commands, mention files and attach images. */
function ChatStart() {
  return <div className="chat-start">
    <h2>{t('startTheConversation')}</h2>
    <dl className="chat-tips">
      <div><dt><kbd>/</kbd></dt><dd>{t('conversationCommandExamples')} <code>/resume</code></dd></div>
      <div><dt><kbd>@</kbd></dt><dd>{t('mentionAnActivityFile')}</dd></div>
      <div><dt><kbd>Ctrl</kbd>+<kbd>V</kbd></dt><dd>{t('pasteImagesOrDragThemHere')}</dd></div>
      <div><dt><kbd>Shift</kbd>+<kbd>Enter</kbd></dt><dd>{t('insertALineBreakWithoutSending')}</dd></div>
    </dl>
  </div>
}

/** The session's chat: live timeline, queue and composer; archived sessions are read only. */
export function Conversation({ session, connected, inventory, checkingAgents, archived, previous, open, otherSessions }: { open:(item:WorkspaceTab)=>void; archived?:boolean; previous?:Event[]; session: Session; otherSessions:Session[]; connected: boolean; inventory?:AgentInventoryState; checkingAgents:boolean }) {
  const conversation = composerKey(session.target)
  const messages = usePendingMessages(conversation, session.events)
  const [resuming,setResuming]=useState(false)
  const job=session.assignment ?? otherSessions.find(s=>s.target.sessionId===session.assignmentSession)?.assignment
  const limit=otherSessions.find(s=>s.target.sessionId===session.assignmentSession)?.accessMode
  const available=!job || job.state==='active' || (job.intent==='read' && job.state==='blocked')
  const provider=session.provider??'claude'
  const client=inventory?.clients.find(item=>item.id===provider)
  const canExecute=connected&&client?.status==='ready'
  const agent=providerNames[provider]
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
  return <section className="conversation-body" aria-label={t('conversation')}>
    {!archived && session.showPreviousConversations && !session.historyAllowed && <Notice tone="warn" className="chat-notice" actions={
      <button type="button" disabled={!connected || busy} onClick={()=>void sessionAction('chat.allowHistory')}>{t('allowReading')}</button>}>
      <p>{t('earlierConversationAccessHint')}</p>
    </Notice>}
    <Timeline conversation={conversation} events={messages} cwd={cwd} target={session.target} markdown={markdown} readOnly={archived} toolCalls={toolCalls}
      running={session.running} onOpen={available ? target=>open({kind:'session',target}) : undefined}
      empty={!failure && (archived ? <p className="chat-start">{t('noMessagesInThisConversation')}</p> : <ChatStart/>)}/>
    {failure && <div className="conversation-alert"><ConnectionError agent={agent} failure={failure} error={error} busy={busy} connected={canExecute} reconnect={()=>void sessionAction('chat.reconnect')}/></div>}
    {!!(conversations.length || rewound.length) && <details className="previous-conversations"><summary>{t('earlierConversations')}</summary>
      {conversations.map(([id,events])=><PastTimeline key={id} events={events} cwd={cwd} target={{...session.target,conversationId:id}} markdown={markdown} toolCalls={toolCalls}/>)}
      {rewound.map((events,i)=><PastTimeline key={`rewound:${events[0]?.sequence ?? i}`} events={events} cwd={cwd} target={session.target} markdown={markdown} toolCalls={toolCalls}/>)}
    </details>}
    {!archived && <>
      {!available && session.question && <p className="chat-note">{t('endedAssignmentAnswerHint')}</p>}
      <SubagentStrip session={session} open={task=>{ const tab=subagentTab(task); if(tab) open(tab) }}/>
      <QueueCards session={session} connected={connected} canExecute={canExecute}/>
      <PendingDock session={session}/>
      {connected&&!canExecute&&!failure&&<p className="chat-note" role="status">
        {checkingAgents?t('agentSetupChecking'):agent+t(client?.status==='login'?'signInRequiredSuffix':'providerUnavailableSuffix')}
      </p>}
      <Composer session={session} otherSessions={otherSessions} limit={limit} connected={connected} available={available} inventory={inventory} canExecute={canExecute} failed={!!failure} onResume={()=>setResuming(true)}/>
      {resuming && <ResumeSession sessions={otherSessions} close={()=>setResuming(false)} open={target=>open({kind:'session',target})}/>}
    </>}
    {archived && <p className="composer-mode archived-mode"><Icon name="shield"/><output aria-label={t('sessionAccessMode')}>{modeLabels[sessionEffectiveAccess(session)]}</output></p>}
  </section>
}
