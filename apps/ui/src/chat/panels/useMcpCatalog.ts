import { useCallback, useRef } from 'react'
import { command } from '@mirai/contracts'
import type { Session } from '../../navigation'
import { commandRevision } from '../agentCommands'
import {detailCall} from '../../projects/projectDetails'
import {checkedMcp,keepMcp} from './mcpRecovery'
import { useSnapshot } from './useSnapshot'

export function useMcpCatalog(session:Session) {
  const target = useRef(session.target)
  target.current = session.target
  const codex=session.provider==='codex'
  const provider=session.provider??'claude'
  const load = useCallback(async () => {
    const request=codex?command('chat.codexComposer',target.current,{action:'mcp.list'}):
      command('chat.agentMcp',target.current,{provider})
    return checkedMcp(await detailCall(req=>window.mirai!.command(req),request),provider)
  }, [codex,provider])
  const changed = session.events.findLast(event => event.kind==='chat.codexComposer.changed' && event.payload.panel==='mcp')
  const revision = codex ? changed?.sequence : provider==='copilot' ? commandRevision(session) : undefined
  const {value, busy, cause: loadError, refresh,inspect} = useSnapshot(load, revision, keepMcp)
  return {catalog:loadError&&!value?.servers.length?undefined:value, revision, busy, loadError, refresh,inspect}
}
