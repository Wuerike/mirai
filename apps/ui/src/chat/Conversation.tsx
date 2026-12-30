import {useChatFile} from './ChatLink'
import { ConnectionError,settleConnection } from './ConnectionError'
import { Button, Recovery } from '../ui'
import {HistoryAccess} from './HistoryIssue'
import { t } from '../settings/text'
import {providerNames} from '@mirai/contracts'
import {useBlockCommands} from './BlockActions'
import { modeLabels } from '../sessions/AccessModePicker'
import { useContext, useMemo, useState, useLayoutEffect } from 'react'
import { type WorkspaceTab, type Event, type AgentInventoryState } from '@mirai/contracts'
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
import { composerKey,composerFieldId } from './composerTarget'
import { SessionDefaultsContext } from '../sessions/defaults'
import { MentionDirectoryContext, useMentionDirectory } from './mentionDirectory'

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
export function Conversation({ configure, session, connected, inventory, catalogRevisions, checkingAgents, agentDetectionError, detectAgents, archived, previous, open, otherSessions, projectRevision=0, revealProject=()=>{} }: { configure?:()=>void; open:(item:WorkspaceTab)=>void; archived?:boolean; previous?:Event[]; session: Session; otherSessions:Session[]; projectRevision?:number; revealProject?:(id:string)=>void; connected: boolean; inventory?:AgentInventoryState; catalogRevisions?:import('./useModelCatalog').CatalogRevisions; checkingAgents:boolean;agentDetectionError?:string;detectAgents?:()=>void }) {
  const directory=useMentionDirectory(session.target,[session,...otherSessions],projectRevision,connected,open,revealProject)
  const conversation = composerKey(session.target)
  const messages = usePendingMessages(session.target, session.events)
  const provider=session.provider??'claude'
  const client=inventory?.clients.find(item=>item.id===provider)
  const canExecute=connected&&client?.status==='ready'
  const agent=providerNames[provider]
  const commands=useBlockCommands(session.target,connected&&!archived,open)
  const markdown:MarkdownActions={commands,
    outgoing:({operationId,payload})=>{
      const peer=otherSessions.find(other=>other.target.sessionId===payload.destination)
      const state=peer?.events.findLast(event=>event.operationId===operationId&&event.kind==='chat.messageDelivery')?.payload.state
      const status=state==='delivered'?'delivered':state==='denied'?'denied':state==='unavailable'?'unavailable':
        state==='uncertain'||!peer?'uncertainDelivery':'pending'
      return <div className="chat-note" role="status">
        <Button disabled={!peer} onClick={()=>peer&&open({kind:'session',target:peer.target})}>
          {t('sentToSession',peer?.title??String(payload.title))}
        </Button> · {t(status)}
      </div>
    },
    onFile:useChatFile(session.target,open)}
  const [recovered,setRecovered]=useState<number>()
  useLayoutEffect(()=>{
    if(!session.failure&&session.connectionRevision)settleConnection(conversation,provider)
  },[conversation,provider,session.failure,session.connectionRevision])
  const { toolCalls } = useContext(SessionDefaultsContext)
  const failure=archived||recovered===(session.failureRevision??0)?undefined:session.failure
  const conversations = useMemo(()=>{
    const byConversation=new Map<string,Event[]>()
    for (const event of previous ?? []) {
      const id=event.target.conversationId ?? ''
      byConversation.set(id,[...byConversation.get(id) ?? [],event])
    }
    return [...byConversation]
  },[previous])
  const cwd=session.cwd ?? ''
  return <MentionDirectoryContext.Provider value={directory}><section className="conversation-body" aria-label={t('conversation')}>
    {!archived&&session.showPreviousConversations&&<HistoryAccess key={conversation} target={session.target}
      allowed={!!session.historyAllowed} connected={connected}/>}
    <Timeline conversation={conversation}
      review={archived?undefined:()=>document.getElementById(composerFieldId(session.key))?.focus({preventScroll:true})} events={messages} cwd={cwd} target={session.target} markdown={markdown} toolCalls={toolCalls}
      empty={!failure && (archived ? <p className="chat-start">{t('noMessagesInThisConversation')}</p> : <ChatStart/>)}/>
    {failure&&<Recovery><ConnectionError key={conversation+provider} session={session} connected={connected}
        canExecute={canExecute} open={open} configure={configure} confirmed={()=>setRecovered(session.failureRevision??0)}/></Recovery>}
    {!!conversations.length && <details className="previous-conversations"><summary>{t('earlierConversations')}</summary>
      {conversations.map(([id,events])=><PastTimeline key={id} events={events} cwd={cwd} target={{...session.target,conversationId:id}} markdown={markdown} toolCalls={toolCalls}/>)}
    </details>}
    {!archived && <>
      <SubagentStrip session={session} open={task=>{ const tab=subagentTab(task); if(tab) open(tab) }}/>
      <QueueCards session={session} connected={connected} canExecute={canExecute}/>
      <PendingDock session={session}/>
      {connected&&!canExecute&&!failure&&<p className="chat-note agent-detection-note" role="status">
        {checkingAgents?t('agentSetupChecking'):agentDetectionError||client?.status==='failed'?t('chatDetectionHint'):agent+t(client?.status==='login'?'signInRequiredSuffix':'providerUnavailableSuffix')}
      </p>}
      {connected&&!canExecute&&!checkingAgents&&<div className="chat-note actions">
        {detectAgents&&!failure&&(agentDetectionError||client?.status==='failed')&&<Button data-detect-agent="" onClick={detectAgents}>{t('tryAgain')}</Button>}
        {inventory?.clients.some(entry=>entry.status==='ready')&&<Button onClick={event=>event.currentTarget.closest('.conversation-body')?.querySelector<HTMLButtonElement>('.picker-trigger')?.click()}>
          {t('chooseReadyAgent')}
        </Button>}
        {configure&&<Button onClick={configure}>{t('agentSetupTitle')}</Button>}
      </div>}
      <TitleSuggestion session={session} connected={connected}/>
      <Composer session={session} otherSessions={otherSessions} connected={connected} inventory={inventory} catalogRevisions={catalogRevisions} canExecute={canExecute} failed={!!failure}/>
    </>}
    {archived && <p className="composer-mode archived-mode"><Icon name="shield"/><output aria-label={t('sessionAccessMode')}>{modeLabels[session.accessMode]}</output></p>}
  </section></MentionDirectoryContext.Provider>
}
