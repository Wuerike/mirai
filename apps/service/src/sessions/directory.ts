import { appError, resolveLocale, sessionKey, type Data, type Target } from '@mirai/contracts'
import { archived } from '../lifecycle/archive'
import type { Chats, ChatSession } from './delegate'
import { resolveDestination } from './resolveDestination'
import { activitySessionTitles } from './titles'

export interface DirectoryDestination {
  id: string
  title: string
  available: boolean
  session: ChatSession
}

export function activityDirectory(chats: Chats, caller: Target): DirectoryDestination[] {
  const origin = chats.session(caller)
  const { store } = chats
  if (archived(store, origin.workspace)) throw appError('activityArchived')
  const titles = activitySessionTitles(store, origin.workspace, resolveLocale(origin.display_locale))
  const rows = store.sql.prepare('SELECT * FROM chat_sessions WHERE workspace=? ORDER BY rowid')
    .all(origin.workspace) as unknown as ChatSession[]
  return rows.map(session=>({id:session.id,title:titles.get(sessionKey(chats.target(session))) ?? session.title,
    available:chats.canReceiveMessage(session),session}))
}

export function checkDirectoryScope(args: Data, allowed: readonly string[]) {
  if ((args.scope !== undefined && args.scope !== 'activity') || Object.keys(args).some(key => key !== 'scope' && !allowed.includes(key)))
    throw appError('sessionCommunicationActivityOnly')
}

export function listSessions(chats: Chats, caller: Target, args: Data) {
  checkDirectoryScope(args, ['name'])
  const destinations = activityDirectory(chats, caller)
  if (args.name === undefined) return { sessions: destinations.map(describeDestination) }
  const result = resolveDestination(destinations, args.name)
  if (result.status === 'unique') return { ...result, destination: describeDestination(result.destination) }
  if (result.status === 'ambiguous') return { ...result, candidates: result.candidates.map(describeDestination) }
  return result
}

export function describeDestination({ id, title, available }: DirectoryDestination) {
  return { id, title, available }
}
