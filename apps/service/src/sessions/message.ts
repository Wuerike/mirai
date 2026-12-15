import { appError, command, isRecord, type Command, type Data, type Target } from '@mirai/contracts'
import { providerMessageText, type ChatProvider, type Content } from '../providers/provider'
import type { Store } from '../storage/database'
import type { Chats } from './delegate'
import { activityDirectory, checkDirectoryScope, describeDestination } from './directory'
import { sessionMessageOperation } from './queue'
import { resolveDestination } from './resolveDestination'

export async function sendSessionMessage(chats: Chats, caller: Target, args: Data, callId: string) {
  checkDirectoryScope(args, ['id', 'name', 'text', 'operationId'])
  const { id, name, text, operationId = callId } = args
  if ((id === undefined) === (name === undefined) || (id !== undefined && (typeof id !== 'string' || !id.trim())))
    throw appError('invalidSessionDestination')
  if (typeof text !== 'string' || !text.trim()) throw appError('invalidMessage')
  if (typeof operationId !== 'string' || !operationId.trim() || operationId.length > 256) throw appError('invalidOperation')
  chats.session(caller)
  const operation = sessionMessageOperation(caller, operationId)
  const request = command('session.message', caller, { ...(id === undefined ? { name } : { id }), text }, operation)
  const receipt = chats.store.receipt(request)
  if (receipt) return deliveryReceipt(chats.store, request, receipt)
  const directory = activityDirectory(chats, caller)
  const result = id === undefined ? resolveDestination(directory, name) : undefined
  if (result?.status === 'ambiguous') return { status: result.status, candidates: result.candidates.map(describeDestination) }
  const selected = result?.status === 'unique' ? result.destination : directory.find(destination => destination.id === id)
  if (!selected) throw appError('sessionDestinationNotFound')
  if (!selected.available || !selected.session) throw appError('sessionDestinationUnavailable')
  const accepted = await chats.acceptSessionMessage(request, selected.session)
  return deliveryReceipt(chats.store, request, accepted)
}

function deliveryReceipt(store: Store, request: Command, accepted: Data) {
  const status = store.sql.prepare(`SELECT json_extract(payload,'$.state') AS state FROM events
    WHERE operation_id=? AND kind='chat.messageDelivery' ORDER BY sequence DESC LIMIT 1`).get(request.operationId)
  return { ...accepted, ...(status && { delivery: status.state }) }
}

export async function confirmInHistory(app: ChatProvider, thread: string, content: Content) {
  const expected = providerMessageText(content)
  const history = await app.history(thread).catch(() => [])
  const matches = history.filter(turn => Array.isArray(turn.items) && turn.items.some(item =>
    isRecord(item) && item.type === 'userMessage' && Array.isArray(item.content) &&
    item.content.some(part => isRecord(part) && part.type === 'text' && part.text === expected)))
  return matches.length === 1 && typeof matches[0].id === 'string' ? matches[0].id : undefined
}
