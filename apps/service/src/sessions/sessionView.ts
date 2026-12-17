import { setTimeout as delay } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { ApplicationError, appError, blockedError, isMessage, isRecord, type Command,
  type SessionViewStatus, type Target } from '@mirai/contracts'
import { abortSessionTerminalStartup, managedTerminalStatus, releaseSessionTerminal, spawnSessionTerminal } from '../environment/terminal'
import { archived } from '../lifecycle/archive'
import { awaitAgentExit, type ChatProvider } from '../providers/provider'
import type { Store } from '../storage/database'
import type { ChatSession, Chats } from './chats'
import { conversationBlockers } from './lifecycle'
import { importNativeHistory, requireNativeHistory, type NativeViewHistory } from './importNativeHistory'
import { beginSessionView, beginSessionViewReturn, finishSessionView, readSessionView, recordSessionTerminalProcess,
  recordSessionViewTerminal, type SessionViewTransition } from './sessionViewState'

export interface RestoreChatView {
  generation:string
  read:(app:ChatProvider)=>Promise<boolean>
}

function viewSession(chats:Chats,target:Target) {
  if (target.projectId || target.worktreeId || target.turnId) throw appError('invalidConversationTarget')
  return chats.session(target)
}

function sessionViewStatus(chats: Chats, session: ChatSession): SessionViewStatus {
  const current=readSessionView(chats.store,session.id)
  const target=chats.target(session),provider=session.provider ?? 'claude'
  const status:SessionViewStatus={view:'chat',phase:'idle',provider,canOpenTerminal:false,canReturnToChat:false}
  if (!current) {
    if (archived(chats.store,session.workspace)) status.issue=appError('activityArchived').issue
    else if (!chats.supportsTerminal(session)) status.issue=appError('agentTerminalUnavailable').issue
    else {
      const reasons=conversationBlockers(chats.store,session)
      if (chats.hasNativeReader(session.id)) reasons.push({code:'operationInProgress',args:[]})
      if (reasons.length) status.issue=blockedError('cannotOpenAgentTerminal',reasons,', ').issue
      else {
        status.canOpenTerminal=true
        status.confirmation={target,provider}
      }
    }
    return status
  }
  status.phase=current.phase
  if (current.phase==='returning') return { ...status,canReturnToChat:true }
  if (current.phase==='opening' && current.terminalId && managedTerminalStatus(chats.store,target,current.terminalId))
    status.terminalId=current.terminalId
  if (current.phase==='terminal') {
    status.view='terminal'
    if (current.terminalId) status.terminalId=current.terminalId
  }
  try { requireTerminalExit(chats.store,target,current); status.canReturnToChat=true }
  catch (error) {
    if (current.phase==='terminal' && error instanceof ApplicationError) status.issue=error.issue
  }
  return status
}

function publishView(chats:Chats,request:Command,session:ChatSession,error?:unknown) {
  const status=sessionViewStatus(chats,session)
  if (error instanceof ApplicationError) status.issue=error.issue
  chats.store.append(request,'session.view.changed',status)
  return status
}

export async function readSessionViewStatus(chats:Chats,request:Command) {
  const session=viewSession(chats,request.target)
  const status=sessionViewStatus(chats,session)
  if (status.canOpenTerminal) {
    try { await chats.requireInstalled(session) }
    catch (error) {
      return {...status,canOpenTerminal:false,confirmation:undefined,
        issue:error instanceof ApplicationError ? error.issue : appError('agentTerminalUnavailable').issue}
    }
  }
  const latest=chats.store.sql.prepare(`SELECT payload FROM events WHERE kind='session.view.changed'
    AND json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? ORDER BY sequence DESC LIMIT 1`)
    .get(session.id,session.conversation)
  if (latest) {
    const state=JSON.parse(String(latest.payload))
    if ((status.canOpenTerminal || status.phase!=='idle') && state.provider===status.provider &&
        state.phase===status.phase && isMessage(state.issue)) status.issue=state.issue
  }
  return status
}

export async function changeSessionView(chats:Chats,request:Command,destination:'terminal'|'chat') {
  const session=viewSession(chats,request.target)
  if (destination==='terminal') {
    const confirmation=request.payload.confirmation
    if (isRecord(confirmation) && !isDeepStrictEqual(confirmation.target,chats.target(session))) throw appError('invalidConversationTarget')
    if (request.payload.confirmedPolicy!==true || !isRecord(confirmation) || confirmation.provider!==(session.provider ?? 'claude'))
      throw appError('agentTerminalPolicyConfirmation')
  }
  try {
    return destination==='terminal' ? await openSessionTerminal(chats,request,session) : await restoreSessionChat(chats,request,session)
  } catch (error) {
    const failure=error instanceof ApplicationError ? error :
      appError(destination==='terminal'?'agentTerminalStartFailed':'nativeHistoryUnverified')
    publishView(chats,request,session,failure)
    throw failure
  }
}

function requireIdle(chats: Chats, session: ChatSession, provider?: ChatProvider) {
  const reasons=conversationBlockers(chats.store,session)
  if (provider?.running && !reasons.some(r=>r.code==='activeTurnBlocker')) reasons.push({code:'activeTurnBlocker',args:[]})
  if (chats.hasNativeReader(session.id)) reasons.push({code:'operationInProgress',args:[]})
  if (reasons.length) throw blockedError('cannotOpenAgentTerminal',reasons,', ')
}

async function openSessionTerminal(chats: Chats, request: Command,session:ChatSession) {
  const { store }=chats
  if (store.receipt(request)) return sessionViewStatus(chats,session)
  if (readSessionView(store,session.id)) {
    store.once(request,()=>({alreadyOpening:true}))
    return sessionViewStatus(chats,session)
  }
  if (!chats.supportsTerminal(session)) throw appError('agentTerminalUnavailable')
  requireIdle(chats,session)
  const app=await chats.connect(session,{strictResume:!!session.thread_id})
  requireIdle(chats,session,app)
  if (!app.prepareTerminal) throw appError('agentTerminalUnavailable')
  if (!session.thread_id) throw appError('agentTerminalOriginUnavailable')
  const plan=await app.prepareTerminal({threadId:session.thread_id,title:session.title,
    model:session.model==='default'?undefined:session.model??undefined,
    effort:session.effort==='default'?undefined:session.effort??undefined})
  const latest=chats.session(request.target)
  const { origin }=plan
  if (origin.provider!==(latest.provider ?? 'claude') || origin.threadId!==session.thread_id ||
      origin.threadId!==latest.thread_id || !origin.profile.trim() || origin.cwd!==latest.cwd ||
      plan.program.processCwd!==latest.cwd) throw appError('agentTerminalOriginUnavailable')
  requireIdle(chats,latest,app)
  const { generation }=beginSessionView(store,request,origin)
  publishView(chats,request,latest)

  let policyFailure:unknown
  try { await plan.applyNativePolicy?.() }
  catch(error) { policyFailure=error??appError('agentTerminalStartFailed') }
  const closing=chats.disconnectSession(session.id,true)
  try {
    await awaitAgentExit(closing)
  } catch (error) {
    // A late resolution still proves that the chat can regain control. A rejected close cannot.
    void closing?.then(()=>{
      if (store.sql.isOpen) {
        finishSessionView(store,session.id,generation,'opening')
        publishView(chats,request,latest,error)
      }
    }).catch(()=>{})
    throw error
  }
  if (policyFailure!==undefined) {
    finishSessionView(store,session.id,generation,'opening')
    throw policyFailure
  }
  const target=chats.target(latest)
  let terminalId:string|undefined
  try {
    const terminal=spawnSessionTerminal(store,target,origin.provider,plan.program,plan.args,{
      generation,onExit:()=>{
        const current=readSessionView(store,session.id)
        if (current?.generation===generation) publishView(chats,request,latest)
      },
    })
    terminalId=terminal.id
    // Attach the emulator before waiting for visible output. A TUI can ask it for terminal settings first.
    publishView(chats,request,latest)
    const deadline=Date.now()+45_000
    let knownPid=0
    for (;;) {
      const status=managedTerminalStatus(store,target,terminal.id,origin.provider)
      if (status?.exitCode!==undefined) throw appError('agentTerminalStartFailed')
      if (status && status.pid>0 && status.pid!==knownPid) {
        knownPid=status.pid
        recordSessionTerminalProcess(store,session.id,generation,terminal.id,knownPid)
      }
      if (status?.ready && status.pid>0) {
        recordSessionViewTerminal(store,session.id,generation,{terminalId:terminal.id,processId:status.pid})
        return publishView(chats,request,latest)
      }
      if (Date.now()>=deadline) throw appError('agentTerminalStartFailed')
      await delay(25)
    }
  } catch (error) {
    if (!terminalId) {
      finishSessionView(store,session.id,generation,'opening')
      throw error
    }
    abortSessionTerminalStartup(store,target,terminalId,generation)
    const deadline=Date.now()+5000
    while (Date.now()<deadline) {
      if (managedTerminalStatus(store,target,terminalId)?.exitCode!==undefined) {
        finishSessionView(store,session.id,generation,'opening')
        releaseSessionTerminal(store,target,terminalId)
        throw error
      }
      await delay(25)
    }
    throw appError('agentExitUnconfirmed')
  }
}

function requireTerminalExit(store:Store,target:Target,current:SessionViewTransition) {
  if (current.exitCode!==null) return
  const status=current.terminalId && managedTerminalStatus(store,target,current.terminalId)
  if (status) {
    if (status.exitCode!==undefined) return
    throw appError('agentTerminalHasControl')
  }
  // On a restarted service a persisted local PID can prove absence. A wrapper PID
  // cannot prove the guest process exited, and access errors never prove absence.
  if (current.localProcess && current.processId) {
    try { process.kill(current.processId,0) }
    catch (error) { if ((error as NodeJS.ErrnoException).code==='ESRCH') return }
  }
  throw appError('agentExitUnconfirmed')
}

function requireEmptyCopilotReservation(store:Store,view:SessionViewTransition,history:NativeViewHistory) {
  const {sessionId,conversation,threadId,provider}=view
  if(provider!=='copilot'||view.checkpoint?.reserved!==true||history.messages.length||
    !isDeepStrictEqual(history.since,view.checkpoint)||!isDeepStrictEqual(history.checkpoint,view.checkpoint)||
    !store.sql.prepare(`SELECT 1 FROM native_conversations
      WHERE session_id=? AND conversation=? AND thread_id=? AND provider=? AND last_sequence=0
      AND NOT EXISTS(SELECT 1 FROM events WHERE json_extract(target,'$.conversationId')=?
        AND kind IN ('chat.message','chat.item','turn.started','turn.completed'))
      AND NOT EXISTS(SELECT 1 FROM native_history_receipts WHERE session_id=? AND conversation=? AND thread_id=? AND provider=?)`)
      .get(sessionId,conversation,threadId,provider,conversation,sessionId,conversation,threadId,provider))
    throw appError('nativeHistoryUnverified')
}

async function restoreSessionChat(chats:Chats,request:Command,session:ChatSession):Promise<SessionViewStatus> {
  const {store}=chats,target=chats.target(session)
  if (store.receipt(request)) return sessionViewStatus(chats,session)
  const current=readSessionView(store,session.id)
  if (!current) {
    store.once(request,()=>({alreadyInChat:true}))
    return sessionViewStatus(chats,session)
  }
  if (current.conversation!==session.conversation || current.threadId!==session.thread_id ||
      current.provider!==(session.provider ?? 'claude') || current.cwd!==session.cwd) throw appError('agentTerminalOriginUnavailable')

  if (current.phase!=='returning') {
    requireTerminalExit(store,target,current)
    if (current.phase==='opening') {
      finishSessionView(store,session.id,current.generation,'opening')
      if (current.terminalId) releaseSessionTerminal(store,target,current.terminalId)
      return publishView(chats,request,session)
    }
    beginSessionViewReturn(store,session.id,current.generation)
    publishView(chats,request,session)
  }
  let history:NativeViewHistory|undefined
  await chats.connect(session,{strictResume:true},true,undefined,{
    generation:current.generation,read:async app=>{
      if (!app.readTerminalHistory) throw appError('agentTerminalUnavailable')
      history=await app.readTerminalHistory(current)
      requireNativeHistory(current,history)
      if(history.unmaterialized)requireEmptyCopilotReservation(store,current,history)
      return history.unmaterialized===true
    },
  })
  try {
    if (!history) throw appError('nativeHistoryUnverified')
    const imported=history
    if(!imported.unmaterialized)importNativeHistory(store,request,current.generation,imported)
    store.once(request,()=>{
      if(imported.unmaterialized){
        requireEmptyCopilotReservation(store,current,imported)
        const changed=store.sql.prepare(`UPDATE chat_sessions SET thread_id=?
          WHERE id=? AND conversation=? AND provider='copilot' AND thread_id=? AND ended_at IS NULL`)
          .run(session.thread_id,session.id,session.conversation,current.threadId)
        if(!changed.changes)throw appError('agentTerminalOriginUnavailable')
      }
      finishSessionView(store,session.id,current.generation,'returning')
      return {restored:true}
    })
  } catch (error) {
    await awaitAgentExit(chats.disconnectSession(session.id,true))
    throw error
  }
  if (current.terminalId) releaseSessionTerminal(store,target,current.terminalId)
  return publishView(chats,request,session)
}
