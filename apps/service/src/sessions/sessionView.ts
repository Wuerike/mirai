import { setTimeout as delay } from 'node:timers/promises'
import { appError, blockedError, type Command } from '@mirai/contracts'
import { abortSessionTerminalStartup, managedTerminalStatus, releaseSessionTerminal, spawnSessionTerminal } from '../environment/terminal'
import { awaitAgentExit, type ChatProvider } from '../providers/provider'
import type { ChatSession, Chats } from './chats'
import { conversationBlockers } from './lifecycle'
import { beginSessionView, finishSessionView, readSessionView, recordSessionViewTerminal, type SessionViewPhase } from './sessionViewState'

export interface SessionViewStatus {
  view: 'chat' | 'terminal'
  phase: 'idle' | SessionViewPhase
  terminalId?: string
}

export function sessionViewStatus(chats: Chats, session: ChatSession): SessionViewStatus {
  const current=readSessionView(chats.store,session.id)
  if (!current) return {view:'chat',phase:'idle'}
  if (current.phase==='terminal') return {view:'terminal',phase:'terminal',terminalId:current.terminalId!}
  return {view:current.phase==='returning'?'terminal':'chat',phase:current.phase}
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

  const closing=chats.disconnectSession(session.id)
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
    for (;;) {
      const status=managedTerminalStatus(store,target,terminal.id)
      if (status?.exitCode!==undefined) throw appError('agentTerminalStartFailed')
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
