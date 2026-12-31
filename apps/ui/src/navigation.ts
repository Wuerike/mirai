import {signalFolder} from './settings/bridge'
import {startupEnvironments,startupFailure} from './startup'
import {appError} from '@mirai/contracts'
import type {ActionReport} from './tabs/tabRecovery'
import {translate} from './settings/text'
import {locale} from './settings/locale'
import {type Message,isMessage,eventErrorText, isEffortLevel,isProviderName,type EffortLevel,type ProviderName} from '@mirai/contracts'
import {observeEnvironment,serviceFailure,type EnvironmentView} from './serviceRecovery'
import { useEffect, useRef, useState } from 'react'
import { projectSessionTitles, readTitleOffer, type TitleOffer, sessionKey, sessionAccessMode, sessionMessageSender, type SessionMessageSender, type AccessMode, command, type DesktopApi, type Event, isRecord, type Target } from '@mirai/contracts'
import { latestTasks, type SubagentTask } from './chat/subagents'
import { stripKey } from './tabs/useTabStrips'

declare global { interface Window { mirai?: DesktopApi } }
export interface QueueItem { id: string; text: string; attachments: unknown[]; sender?: SessionMessageSender }
export interface Session { provider?:ProviderName; titleOffer?:TitleOffer; ended?:boolean; accessMode:AccessMode; nextAccessMode?:AccessMode; key: string; target: Target; title: string;
  /** Conversation events the timeline projects: chat.*, turn.* and queue.updated. */
  events: Event[]; queue: { items: QueueItem[]; paused: boolean; cause?:string }; pendingRequests: Event[]; running: boolean
  turnNotice?:{sequence:number; reason:'sessionReady'|'turnFailed'}
  /** Submitted prompts can be recalled even after a new conversation starts in the same session. */
  promptEvents?: Event[]
  connectionRevision?: number
  failureRevision?:number
  /** The conversation's Claude subagents, last state of each. */
  tasks: SubagentTask[]
  initialConfiguration?:boolean; model?: string; modelLabel?: string; effort?: EffortLevel; context?: { used: number; window?: number }; status?: string; cwd?: string; showPreviousConversations?: boolean; archivedHistory?: string[]; historyAllowed?: boolean; failure?: string; failureCode?:Message['code'] }
export { sessionKey } from '@mirai/contracts'

export function projectSessions(events: Event[], language=locale()): Session[] {
  const sessions = new Map<string, Session>()
  const titles = projectSessionTitles(events, language)
  for (const event of events) {
    if (!event.target.sessionId) continue
    const key = sessionKey(event.target)
    if (event.kind === 'session.opened') {
      const previous = sessions.get(key)
      sessions.set(key, { key,provider:isProviderName(event.payload.provider)?event.payload.provider:previous?.provider??'claude', target: event.target, title: titles.get(key) ?? event.target.sessionId, titleOffer:previous?.titleOffer,
        accessMode:sessionAccessMode(event.payload.accessMode,'full-access'),
        cwd: String(event.payload.cwd ?? ''), events: previous?.events ?? [], promptEvents: previous?.promptEvents ?? [],
        queue: previous?.queue ?? { items: [], paused: false }, pendingRequests: previous?.pendingRequests ?? [], running: previous?.running ?? false, tasks: [],
        initialConfiguration:typeof event.payload.model==='string'||isEffortLevel(event.payload.effort),
        model: typeof event.payload.model === 'string' ? event.payload.model : previous?.model,
        modelLabel:typeof event.payload.modelLabel==='string'?event.payload.modelLabel:previous?.modelLabel,
        effort:isEffortLevel(event.payload.effort)?event.payload.effort:previous?.effort,context: previous?.context })
    }
    const session = sessions.get(key)
    if (!session) continue
    if(event.kind==='session.provider' && isProviderName(event.payload.provider) && event.target.conversationId===session.target.conversationId){
      session.provider=event.payload.provider;session.failure=undefined;session.failureCode=undefined;session.model=undefined;session.modelLabel=undefined;session.effort=undefined
    }
    if (event.kind === 'session.reset') {
      session.initialConfiguration=false
      session.target = event.target
      session.events = []
      session.queue = { items: [], paused: false }
      session.pendingRequests = []
      session.running = false
      session.turnNotice = undefined
      session.context = undefined
      session.status = undefined
      session.showPreviousConversations = true
      session.archivedHistory = undefined
      session.historyAllowed = false
      session.failureCode = undefined
      session.failure = undefined
    }
    // The mode belongs to the session, whatever conversation it is in.
    if (event.kind==='session.accessMode') {
      session.accessMode=sessionAccessMode(event.payload.accessMode,session.accessMode)
      session.nextAccessMode=undefined
    }
    if (event.kind==='session.accessModePending') {
      session.nextAccessMode=event.payload.accessMode === null ? undefined : sessionAccessMode(event.payload.accessMode,session.accessMode)
    }
    if (event.kind === 'queue.updated' || event.kind === 'chat.message' && event.payload.role === 'user') session.promptEvents?.push(event)
    // Naming belongs to the session, including across conversation resets.
    if (event.kind==='session.titleSuggested') {
      const offer=readTitleOffer(event.payload.offer)
      if (offer)session.titleOffer=offer
    }
    if (event.kind==='session.titleDecided' || event.kind==='session.renamed') session.titleOffer=undefined
    if (event.target.conversationId !== session.target.conversationId) continue
    if (event.kind==='session.ended' || event.kind==='session.resumed') session.ended=event.kind==='session.ended'
    if (event.kind==='session.ended' || event.kind==='turn.started') session.turnNotice=undefined
    if (event.kind === 'session.historyArchived' && typeof event.payload.conversationId === 'string') {
      session.archivedHistory ??= []
      session.archivedHistory.push(event.payload.conversationId)
    }
    if (event.kind === 'history.allowed') session.historyAllowed = true
    if (event.kind==='provider.reconnected' || event.kind==='provider.restored')
      session.connectionRevision=event.sequence
    if (event.kind === 'provider.reconnecting') session.status = translate(language, 'agentReconnecting')
    if (event.kind === 'provider.intervention') {
      session.status = undefined
      session.failureRevision = event.sequence
      session.failureCode = isMessage(event.payload.issue)?event.payload.issue.code:undefined
      session.failure = eventErrorText(event.payload,language).replace(/^Error: /,'')
    }
    if (event.kind === 'provider.restored' || event.kind === 'provider.reconnected') {
      session.status = undefined
      session.failureCode = undefined
      session.failure = undefined
    }
    const p = event.payload
    if (event.kind.startsWith('handoff.') || event.kind.startsWith('chat.') || event.kind.startsWith('turn.') || event.kind === 'queue.updated') session.events.push(event)
    if (event.kind === 'queue.updated') session.queue = { paused: p.paused === true,
      ...(p.paused===true&&typeof p.cause==='string'&&{cause:p.cause}),items: Array.isArray(p.items) ? p.items.filter(isRecord)
      .map(i => ({ id: String(i.id), text: String(i.text ?? ''), attachments: Array.isArray(i.attachments) ? i.attachments : [], sender: sessionMessageSender(i.sender) })) : [] }
    if (event.kind === 'chat.request') session.pendingRequests = [...session.pendingRequests.filter(r => r.payload.requestId !== p.requestId),
      ...p.state === 'pending' ? [event] : []]
    if (event.kind === 'chat.model' && typeof p.model === 'string' && (p.provider===undefined||p.provider===session.provider)) {
      session.model=p.model
      session.modelLabel=typeof p.modelLabel==='string'?p.modelLabel:undefined
      session.effort=isEffortLevel(p.effort)?p.effort:undefined
      if(session.initialConfiguration&&!session.events.some(item=>item.kind==='chat.message'||item.kind==='turn.started')){session.failure=undefined;session.failureCode=undefined}
    }
    if (event.kind === 'turn.started') session.running = true
    if (event.kind === 'turn.completed') {
      session.running = false
      // The next queue item may already have been dequeued by the end of this page.
      session.turnNotice = p.status==='failed' ? {sequence:event.sequence,reason:'turnFailed'} :
        p.status==='completed' && !session.queue.items.length ? {sequence:event.sequence,reason:'sessionReady'} : undefined
      const usage = isRecord(p.usage) ? p.usage : undefined
      if (typeof usage?.contextTokens === 'number')
        session.context = { used: usage.contextTokens, ...typeof p.contextWindow === 'number' ? { window: p.contextWindow } : {} }
    }
    // The timeline shows the running turn and how it ended.
    if (event.kind === 'turn.started' || event.kind === 'turn.completed') session.status = undefined
    if (!session.failure && (event.kind === 'chat.failed' || event.kind === 'provider.disconnected')) session.status = eventErrorText(event.payload,language)
    if (event.kind === 'chat.messageDelivery' && p.state === 'unavailable') session.status = eventErrorText(p,language)
  }
  for (const session of sessions.values()) {
    session.tasks = latestTasks(session.events)
  }
  return [...sessions.values()]
}
export interface ActivitySessionGroup {
  open:Session[]
  ended:Session[]
  tasks:Map<string,SubagentTask[]>
  running:number
}

export function projectActivitySessionGroups(sessions:Session[],events:Event[]) {
  const groups=new Map<string,ActivitySessionGroup>()
  const known=new Map(sessions.map(session=>[session.key,session]))
  for(const session of sessions) {
    const key=stripKey(session.target)
    let group=groups.get(key)
    if(!group){group={open:[],ended:[],tasks:new Map(),running:0};groups.set(key,group)}
    const items=session.ended ? group.ended : group.open
    items.push(session)
  }
  const eventsByActivity=new Map<string,Event[]>()
  for(const event of events) {
    if(event.kind!=='chat.task'||!known.has(sessionKey(event.target)))continue
    const key=stripKey(event.target)
    const activityEvents=eventsByActivity.get(key)
    if(activityEvents)activityEvents.push(event)
    else eventsByActivity.set(key,[event])
  }
  for(const [key,activityEvents] of eventsByActivity){
    const group=groups.get(key)
    if(!group)continue
    for(const task of latestTasks(activityEvents)) {
      const id=sessionKey(task.target)
      const tasks=group.tasks.get(id)
      if(tasks)tasks.push(task)
      else group.tasks.set(id,[task])
      if(task.state==='running'&&!known.get(id)?.ended)group.running++
    }
  }
  return groups
}

export function useEnvironments() {
  const [environments,setEnvironments]=useState<EnvironmentView[]>([])
  const [loading,setLoading]=useState(true)
  const [attempt,setAttempt]=useState(0)
  const [discoveryIssue,setDiscoveryIssue]=useState<ActionReport>()
  const reconnect=useRef<(id:string)=>void>(()=>{})
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt restarts a failed discovery.
  useEffect(()=>{
    let active=true
    const stops=new Map<string,()=>void>()
    const cursors=new Map<string,number>()
    const pending=new Set<string>()
    async function attach(){
      try{
        const api=window.mirai
        if(!api)throw appError('serviceDisconnected')
        const {environments:raw}=await api.command(command('desktop.environments',{environmentId:'desktop'}))
        if(!active)return
        const entries=startupEnvironments(raw)
        setDiscoveryIssue(undefined)
        setEnvironments(entries)
        reconnect.current=id=>{
          if(!active||pending.has(id))return
          pending.add(id)
          stops.get(id)?.()
          setEnvironments(current=>current.map(item=>item.id===id?{...item,busy:true}:item))
          stops.set(id,observeEnvironment(api,id,cursors.get(id)??0,(events,error,initial)=>{
            pending.delete(id)
            if(events.length)cursors.set(id,events.at(-1)!.sequence)
            // A service-initiated reconnection has no corresponding renderer command.
            for(const event of events)if(event.kind==='provider.intervention'&&isMessage(event.payload.issue)&&
              event.payload.issue.code==='activityFolderUnavailable')signalFolder(event.target)
            setEnvironments(current=>current.map(item=>{
              if(item.id!==id)return item
              if(error!==undefined)return {...item,busy:false,connected:false,failure:serviceFailure(error,item.failure)}
              const removed=new Set(events.filter(e=>e.kind==='workspace.deleted').map(e=>e.target.workspaceId))
              const history=[...item.events,...events]
              const historyThrough=initial ? history.at(-1)?.sequence : item.historyThrough
              return {id,connected:true,historyThrough,events:removed.size?history.filter(e=>e.kind==='workspace.deleted' ||
                (!removed.has(e.target.workspaceId) && !(isRecord(e.payload.destination) && removed.has(String(e.payload.destination.workspaceId))))):history}
            }))
          }))
        }
        for(const {id} of entries)reconnect.current(id)
      }catch(error){
        if(active)setDiscoveryIssue(previous=>startupFailure('desktop.environments',error,previous))
      }finally{if(active)setLoading(false)}
    }
    void attach()
    return ()=>{active=false;for(const stop of stops.values())stop()}
  },[attempt])
  const failure=environments.find(item=>item.failure)?.failure
  const startupIssue:ActionReport|undefined=discoveryIssue??(failure&&{...failure,intent:'startup'})
  function retry(){
    if(loading)return
    if(!environments.length){setLoading(true);setAttempt(value=>value+1);return}
    for(const env of environments)if(env.failure)reconnect.current(env.id)
  }
  return {environments,loading,startupIssue,retry,reconnect:(id:string)=>reconnect.current(id)}
}
