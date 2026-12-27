import { useCallback, useRef } from 'react'
import { command, isMcpCatalog, appError, providerNames } from '@mirai/contracts'
import type { Session } from '../../navigation'
import { commandRevision } from '../agentCommands'
import { requestCodex } from '../useCodexComposer'
import { useSnapshot } from './useSnapshot'

export function useMcpCatalog(session:Session) {
  const target = useRef(session.target)
  target.current = session.target
  const codex=session.provider==='codex'
  const provider=session.provider??'claude'
  const load = useCallback(async () => {
    const result = codex ? await requestCodex(target.current,'mcp.list') :
      await window.mirai!.command(command('chat.agentMcp',target.current,{provider}))
    if (!isMcpCatalog(result)) throw appError('agentInvalidReply',providerNames[provider])
    return result
  }, [codex,provider])
  const changed = session.events.findLast(event => event.kind==='chat.codexComposer.changed' && event.payload.panel==='mcp')
  const revision = codex ? changed?.sequence : provider==='copilot' ? commandRevision(session) : undefined
  const {value, busy, error: loadError, refresh} = useSnapshot(load, revision)
  return {catalog:value, revision, busy, loadError, refresh}
}
