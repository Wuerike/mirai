import { setTimeout as delay } from 'node:timers/promises'
import { appError, blockedError, type Command, type Target } from '@mirai/contracts'
import { abortSessionTerminalStartup, managedTerminalStatus, releaseSessionTerminal, spawnSessionTerminal } from '../environment/terminal'
import { awaitAgentExit, type ChatProvider } from '../providers/provider'
import type { Store } from '../storage/database'
import type { ChatSession, Chats } from './chats'
import { conversationBlockers } from './lifecycle'
import { importNativeHistory, requireNativeHistory, type NativeViewHistory } from './importNativeHistory'
import { beginSessionView, beginSessionViewReturn, finishSessionView, readSessionView, recordSessionTerminalProcess,
  recordSessionViewTerminal, type SessionViewPhase, type SessionViewTransition } from './sessionViewState'

export interface SessionViewStatus {
  view: 'chat' | 'terminal'
  phase: 'idle' | SessionViewPhase
  terminalId?: string
}

export interface RestoreChatView {
  generation:string
  read:(app:ChatProvider)=>Promise<void>
}

export function sessionViewStatus(chats: Chats, session: ChatSession): SessionViewStatus {
  const current=readSessionView(chats.store,session.id)
  if (!current) return {view:'chat',phase:'idle'}
  if (current.phase==='terminal') return {view:'terminal',phase:'terminal',terminalId:current.terminalId!}
  return {view:'chat',phase:current.phase}
}

function requireIdle(chats: Chats, session: ChatSession, provider?: ChatProvider) {
  const reasons=conversationBlockers(chats.store,session)
  if (provider?.running && !reasons.some(r=>r.code==='activeTurnBlocker')) reasons.push({code:'activeTurnBlocker',args:[]})
  if (chats.hasNativeReader(session.id)) reasons.push({code:'operationInProgress',args:[]})
  if (reasons.length) throw blockedError('cannotOpenAgentTerminal',reasons,', ')
}

export async function openSessionTerminal(chats: Chats, request: Command) {
  const { store }=chats
  const session=chats.session(request.target)
  if (request.target.projectId || request.target.worktreeId || request.target.turnId) throw appError('invalidConversationTarget')
  if (request.payload.confirmedPolicy!==true) throw appError('agentTerminalPolicyConfirmation')
  if (store.receipt(request) || readSessionView(store,session.id)) return sessionViewStatus(chats,session)
  requireIdle(chats,session)
  const app=await chats.connect(session,{strictResume:!!session.thread_id})
  requireIdle(chats,session,app)
  if (!app.prepareTerminal) throw appError('agentTerminalUnavailable')
  if (!session.thread_id) throw appError('agentTerminalOriginUnavailable')
  const plan=await app.prepareTerminal({threadId:session.thread_id,title:session.title})
  const latest=chats.session(request.target)
  const { origin }=plan
  if (origin.provider!==(latest.provider ?? 'claude') || origin.threadId!==session.thread_id ||
      origin.threadId!==latest.thread_id || !origin.profile.trim() || origin.cwd!==latest.cwd ||
      plan.program.processCwd!==latest.cwd) throw appError('agentTerminalOriginUnavailable')
  requireIdle(chats,latest,app)
  const { generation }=beginSessionView(store,request,origin)

  const closing=chats.disconnectSession(session.id,true)
  try {
    await awaitAgentExit(closing)
  } catch (error) {
    // A late resolution still proves that the chat can regain control. A rejected close cannot.
    void closing?.then(()=>{
      if (store.sql.isOpen) finishSessionView(store,session.id,generation,'opening')
    }).catch(()=>{})
    throw error
  }
  const target=chats.target(latest)
  let terminalId:string|undefined
  try {
    const terminal=spawnSessionTerminal(store,target,origin.provider,plan.program,plan.args,generation)
    terminalId=terminal.id
    const deadline=Date.now()+6500
    let knownPid=0
    for (;;) {
      const status=managedTerminalStatus(store,target,terminal.id)
      if (status?.exitCode!==undefined) throw appError('agentTerminalStartFailed')
      if (status && status.pid>0 && status.pid!==knownPid) {
        knownPid=status.pid
        recordSessionTerminalProcess(store,session.id,generation,terminal.id,knownPid)
      }
      // The first PTY frame proves the CLI is rendering. The adapter has already verified the native binding.
      if (status?.hasOutput && status.pid>0) {
        recordSessionViewTerminal(store,session.id,generation,{terminalId:terminal.id,processId:status.pid})
        return sessionViewStatus(chats,session)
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

export async function restoreSessionChat(chats:Chats,request:Command):Promise<SessionViewStatus> {
  const {store}=chats,session=chats.session(request.target),target=chats.target(session)
  if (request.target.projectId || request.target.worktreeId || request.target.turnId) throw appError('invalidConversationTarget')
  if (store.receipt(request)) return sessionViewStatus(chats,session)
  const current=readSessionView(store,session.id)
  if (!current) return sessionViewStatus(chats,session)
  if (current.conversation!==session.conversation || current.threadId!==session.thread_id ||
      current.provider!==(session.provider ?? 'claude') || current.cwd!==session.cwd) throw appError('agentTerminalOriginUnavailable')

  if (current.phase!=='returning') {
    requireTerminalExit(store,target,current)
    if (current.phase==='opening') {
      finishSessionView(store,session.id,current.generation,'opening')
      if (current.terminalId) releaseSessionTerminal(store,target,current.terminalId)
      return sessionViewStatus(chats,session)
    }
    beginSessionViewReturn(store,session.id,current.generation)
  }
  let history:NativeViewHistory|undefined
  await chats.connect(session,{strictResume:true},true,undefined,{
    generation:current.generation,read:async app=>{
      if (!app.readTerminalHistory) throw appError('agentTerminalUnavailable')
      history=await app.readTerminalHistory(current)
      requireNativeHistory(current,history)
    },
  })
  try {
    if (!history) throw appError('nativeHistoryUnverified')
    importNativeHistory(store,request,current.generation,history)
    store.once(request,()=>{
      finishSessionView(store,session.id,current.generation,'returning')
      return {restored:true}
    })
  } catch (error) {
    await awaitAgentExit(chats.disconnectSession(session.id,true))
    throw error
  }
  if (current.terminalId) releaseSessionTerminal(store,target,current.terminalId)
  return sessionViewStatus(chats,session)
}
