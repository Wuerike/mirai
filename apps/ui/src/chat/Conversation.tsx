import {costLabel} from '../workCost'
import { t } from '../settings/text'
import {providerNames} from '@mirai/contracts'
import {createTerminal} from '../worktrees/Terminals'
import { modeLabels } from '../sessions/AccessModePicker'
import { useContext, useEffect, useMemo, useState } from 'react'
import { command, type WorkspaceTab, type Event, type AgentInventoryState } from '@mirai/contracts'
import { Icon } from '../Icon'
import { type Session } from '../navigation'
import { PastTimeline, Timeline, type MarkdownActions } from './TimelineView'
import { QueueCards } from './QueueCards'
import { SubagentStrip } from './SubagentStrip'
import { subagentTab } from './subagents'
import { TitleSuggestion } from '../sessions/SessionActions'
import { PendingDock } from './PendingDock'
import { usePendingMessages } from './pending'
import { Composer } from './Composer'
import { composerKey } from './composerTarget'
import { SessionDefaultsContext } from '../sessions/defaults'
import { Notice } from '../ui/Page'
import { errorText } from '../ui/useAction'
import { MentionDirectoryContext, useMentionDirectory } from './mentionDirectory'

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
      <div><dt><kbd>/</kbd></dt><dd>{t('conversationCommandExamples')}</dd></div>
      <div><dt><kbd>@</kbd></dt><dd>{t('mentionAnActivityFile')}</dd></div>
      <div><dt><kbd>Ctrl</kbd>+<kbd>V</kbd></dt><dd>{t('pasteImagesOrDragThemHere')}</dd></div>
      <div><dt><kbd>Shift</kbd>+<kbd>Enter</kbd></dt><dd>{t('insertALineBreakWithoutSending')}</dd></div>
    </dl>
  </div>
}

/** The session's chat: live timeline, queue and composer; archived sessions are read only. */
export function Conversation({ configure, session, connected, inventory, catalogRevisions, checkingAgents, agentDetectionError, archived, previous, open, otherSessions, projectRevision=0, revealProject=()=>{} }: { configure?:()=>void; open:(item:WorkspaceTab)=>void; archived?:boolean; previous?:Event[]; session: Session; otherSessions:Session[]; projectRevision?:number; revealProject?:(id:string)=>void; connected: boolean; inventory?:AgentInventoryState; catalogRevisions?:import('./useModelCatalog').CatalogRevisions; checkingAgents:boolean;agentDetectionError?:string }) {
  const directory=useMentionDirectory(session.target,[session,...otherSessions],projectRevision,connected,open,revealProject)
  const conversation = composerKey(session.target)
  const messages = usePendingMessages(conversation, session.events)
  const provider=session.provider??'claude'
  const client=inventory?.clients.find(item=>item.id===provider)
  const canExecute=connected&&client?.status==='ready'
  const agent=providerNames[provider]
  const [languages,setLanguages]=useState<string[]>([])
  useEffect(()=>{
    let active=true
    if(connected && !archived)void window.mirai!.command(command('terminal.languages',{environmentId:session.target.environmentId})).then(r=>{
      if(active)setLanguages(r.languages as string[])
    }).catch(()=>{if(active)setLanguages([])})
    else setLanguages([])
    return ()=>{active=false}
  },[session.target.environmentId,connected,archived])
  const markdown:MarkdownActions={languages,
    outgoing:({operationId,payload})=>{
      const peer=otherSessions.find(other=>other.target.sessionId===payload.destination)
      const state=peer?.events.findLast(event=>event.operationId===operationId&&event.kind==='chat.messageDelivery')?.payload.state
      const status=state==='delivered'?'delivered':state==='denied'?'denied':state==='unavailable'?'unavailable':
        state==='uncertain'||!peer?'uncertainDelivery':'pending'
      return <div className="chat-note" role="status">
        <button type="button" disabled={!peer} onClick={()=>peer&&open({kind:'session',target:peer.target})}>
          {t('sentToSession',peer?.title??String(payload.title))}
        </button> · {t(status)}
      </div>
    },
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
  async function sessionAction(action: string) {
    setBusy(true); setError('')
    try { await window.mirai!.command(command(action,session.target)) }
    catch (err) {setError(errorText(err))} finally {setBusy(false)}
  }
  const cwd=session.cwd ?? ''
  return <MentionDirectoryContext.Provider value={directory}><section className="conversation-body" aria-label={t('conversation')}>
    <div className="work-cost session-cost">{t('sessionCost')} · {costLabel(session.cost)}</div>
    {!archived && session.showPreviousConversations && !session.historyAllowed && <Notice tone="warn" className="chat-notice" actions={
      <button type="button" disabled={!connected || busy} onClick={()=>void sessionAction('chat.allowHistory')}>{t('allowReading')}</button>}>
      <p>{t('earlierConversationAccessHint')}</p>
    </Notice>}
    <Timeline conversation={conversation} events={messages} cwd={cwd} target={session.target} markdown={markdown} toolCalls={toolCalls}
      empty={!failure && (archived ? <p className="chat-start">{t('noMessagesInThisConversation')}</p> : <ChatStart/>)}/>
    {failure && <div className="conversation-alert"><ConnectionError agent={agent} failure={failure} error={error} busy={busy} connected={canExecute} reconnect={()=>void sessionAction('chat.reconnect')}/></div>}
    {!!conversations.length && <details className="previous-conversations"><summary>{t('earlierConversations')}</summary>
      {conversations.map(([id,events])=><PastTimeline key={id} events={events} cwd={cwd} target={{...session.target,conversationId:id}} markdown={markdown} toolCalls={toolCalls}/>)}
    </details>}
    {!archived && <>
      <SubagentStrip session={session} open={task=>{ const tab=subagentTab(task); if(tab) open(tab) }}/>
      <QueueCards session={session} connected={connected} canExecute={canExecute}/>
      <PendingDock session={session}/>
      {connected&&!canExecute&&!failure&&<p className="chat-note" role="status">
        {checkingAgents?t('agentSetupChecking'):agentDetectionError||client?.status==='failed'?t('agentSetupDetectionFailed')+(agentDetectionError?' '+agentDetectionError:''):agent+t(client?.status==='login'?'signInRequiredSuffix':'providerUnavailableSuffix')}
      </p>}
      {connected&&!canExecute&&!checkingAgents&&<div className="chat-note actions">
        {inventory?.clients.some(entry=>entry.status==='ready')&&<button type="button"
          onClick={event=>event.currentTarget.closest('.conversation-body')?.querySelector<HTMLButtonElement>('.picker-trigger')?.click()}>
          {t('chooseReadyAgent')}
        </button>}
        {configure&&<button type="button" onClick={configure}>{t('agentSetupTitle')}</button>}
      </div>}
      <TitleSuggestion session={session} connected={connected}/>
      <Composer session={session} otherSessions={otherSessions} connected={connected} inventory={inventory} catalogRevisions={catalogRevisions} canExecute={canExecute} failed={!!failure}/>
    </>}
    {archived && <p className="composer-mode archived-mode"><Icon name="shield"/><output aria-label={t('sessionAccessMode')}>{modeLabels[session.accessMode]}</output></p>}
  </section></MentionDirectoryContext.Provider>
}
