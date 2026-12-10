import { mkdirSync, realpathSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Command, Target } from '@mirai/contracts'
import type { Chats, ChatSession } from '../sessions/delegate'
import { workspaceRoot } from '../workspaces/folder'

export async function openGlobal(chats: Chats, request: Command) {
  const root = dirname(workspaceRoot())
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const {target} = chats.store.once(request, () => {
    const count = chats.store.sql.prepare("SELECT COUNT(*) AS n FROM chat_sessions WHERE role='global'").get()!
    return chats.createGlobal(request, realpathSync(root), 'Global ' + (Number(count.n) + 1))
  }) as {target:Target}
  await chats.connect(chats.session(target))
  return {target}
}

export function listGlobals(chats: Chats) {
  const sessions = chats.store.sql.prepare("SELECT * FROM chat_sessions WHERE role='global' ORDER BY rowid").all() as unknown as ChatSession[]
  return {globals:sessions.map(s => ({target:chats.target(s),title:s.title,cwd:s.cwd}))}
}
