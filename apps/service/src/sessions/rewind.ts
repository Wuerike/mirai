import { appError } from "@mirai/contracts"
import type { Command, Data } from '@mirai/contracts'
import { createBranch } from './branch'
import { textField, type Chats, type ChatSession } from './delegate'
import { scopedAssignment } from '../delegations/writeAccess'

interface Turn { turnId: string; last?: string }

/** The turns of the session's current conversation, in order, without those a rewind took out. */
function turns(chats: Chats, session: ChatSession): Turn[] {
  const rows = chats.store.sql.prepare(`SELECT kind,json_extract(target,'$.turnId') AS turn,payload FROM events
    WHERE json_extract(target,'$.sessionId')=? AND json_extract(target,'$.conversationId')=? AND kind IN ('turn.started','turn.completed','chat.rewound')
    ORDER BY sequence`).all(session.id, session.conversation)
  let list: Turn[] = []
  for (const row of rows) {
    const payload = JSON.parse(String(row.payload)) as Data
    if (row.kind === 'turn.started') list.push({ turnId: String(row.turn) })
    if (row.kind === 'turn.completed') {
      const turn = list.find(t => t.turnId === row.turn)
      if (turn && typeof payload.lastAssistantUuid === 'string') turn.last = payload.lastAssistantUuid
    }
    if (row.kind === 'chat.rewound') {
      const at = list.findIndex(t => t.turnId === payload.fromTurnId)
      if (at >= 0) list = list.slice(0, at)
    }
  }
  return list
}

/** A retried operation answers as the first time, without touching Claude again. */
function done(chats: Chats, request: Command) {
  const row = chats.store.sql.prepare('SELECT result FROM operations WHERE id=?').get(request.operationId)
  return row ? JSON.parse(String(row.result)) as Data : undefined
}

async function settled(chats: Chats, request: Command) {
  const session = chats.session(request.target), turnId = textField(request.payload.turnId, 'Turno')
  const job=scopedAssignment(chats,session)
  if(job && !['active','blocked'].includes(job.state))throw appError('assignmentClosedHistoryAvailableForReview')
  const list = turns(chats, session), index = list.findIndex(t => t.turnId === turnId)
  if (index < 0) throw appError('thisMessageIsNoLongerInTheConversation')
  const app = await chats.connect(session)
  if (app.running) throw appError('waitForTheTurnToFinish')
  return { session, turnId, list, index, app }
}

/**
 * `chat.rewind {turnId, restoreFiles?, dryRun?}`: the conversation goes on from before the message that opened `turnId`.
 * The dry run answers how many turns leave and whether Claude kept file checkpoints for them.
 */
export async function rewind(chats: Chats, request: Command): Promise<Data> {
  const previous = done(chats, request)
  if (previous) return previous
  const { session, turnId, list, index, app } = await settled(chats, request)
  // A provider checkpoint can span files outside the reserved checkout.
  const canRestoreFiles=!session.parent && session.accessMode!=='read-only'
  if (request.payload.dryRun === true) {
    const check = canRestoreFiles && await app.rewindFiles(turnId, true).catch(() => undefined)
    return { turns: list.length - index, files: !!check && !!check.canRewind && !!check.filesChanged?.length }
  }
  if (request.payload.restoreFiles === true) {
    if(!canRestoreFiles)throw appError('fileRestoreUnavailableForThisSession')
    const result = await app.rewindFiles(turnId)
    if (!result.canRewind) throw Error(result.error || 'Não foi possível restaurar os arquivos')
  }
  // The new Claude conversation is a fork of the kept part: the old one stays whole on disk.
  const kept = list.slice(0, index).reverse().find(t => t.last)?.last
  chats.disconnectSession(session.id)
  if (!kept) {
    session.thread_id = null
    chats.store.sql.prepare('UPDATE chat_sessions SET thread_id=NULL WHERE id=?').run(session.id)
  }
  await chats.connect(session, kept ? { resumeAt: kept, fork: true } : {})
  return chats.store.once(request, () => {
    chats.store.append(request, 'chat.rewound', { fromTurnId: turnId })
    return { turns: list.length - index }
  })
}

/** `chat.fork {turnId}`: a new branch session in the same activity and mode, with the turns up to `turnId`'s, inclusive. */
export async function fork(chats: Chats, request: Command): Promise<Data> {
  const previous = done(chats, request)
  if (previous) return previous
  const { session, list, index, app } = await settled(chats, request)
  const last = list.slice(0, index + 1).reverse().find(t => t.last)?.last
  if (!last || !session.thread_id) throw appError('thisMessageHasNoResponseToBranchFrom')
  if(!app.forkThread) throw appError('thisSessionSProviderDoesNotSupportBranching')
  const sessionId=await app.forkThread(session.thread_id,last)
  return createBranch(chats, request, { workspace: session.workspace, cwd: session.cwd, title: `${session.title} · ramificação`,titleSource:{kind:'branch',base:session.title,sessionId:session.id},
    accessMode: session.accessMode, thread: sessionId, assignmentSession:session.delegation ? session.id : session.parent })
}
