import { useCallback, useEffect, useState, type RefObject } from 'react'
import type { Data, McpServer } from '@mirai/contracts'
import type { Session } from '../../navigation'
import { t } from '../../settings/text'
import { errorText } from '../../ui/useAction'
import { requestCodex } from '../useCodexComposer'
import { loginOutcome, serverKey } from './mcpState'
import type { useMcpCatalog } from './useMcpCatalog'

/** The panel remounts this hook when the managed connection changes. */
export function useMcpActions(session:Session, snapshot:ReturnType<typeof useMcpCatalog>,
  server:McpServer|undefined, reconnectOnOpen:RefObject<boolean>) {
  const {catalog,revision,busy,loadError,refresh}=snapshot
  const context=catalog?.mode==='manage' ? catalog.context : undefined
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [link, setLink] = useState<{key:string;url:string;after:number}>()
  const [result, setResult] = useState<{server:string; key:string; text:string}>()
  const act = useCallback(async (action: 'mcp.login'|'mcp.toggle'|'mcp.resource'|'mcp.tool'|'mcp.reload', payload: Data = {}, display?: string) => {
    if (working || !context) return
    setWorking(true);setNote('');setError('')
    try {
      const response = await requestCodex(session.target, action, {name:server?.name,environmentId:server?.environmentId,connectionId:context.connectionId,...payload})
      if (action==='mcp.login' && server && typeof response.url==='string') setLink({key:serverKey(server),url:response.url,after:revision??0})
      else if (display && server) {
        const {context: _context, ...value} = response
        setResult({server:serverKey(server),key:display,text:JSON.stringify(value,null,2)})
      } else {
        setNote(t('codexMcpReloaded'))
        await refresh()
      }
    } catch (cause) {
      setError(errorText(cause))
      if (action==='mcp.reload') await refresh()
    }
    finally {setWorking(false)}
  }, [working, context, server, revision, refresh, session.target])
  useEffect(() => {
    if (!reconnectOnOpen.current || busy || !context) return
    reconnectOnOpen.current = false
    void act('mcp.reload')
  }, [act, busy, context, reconnectOnOpen])
  function reload() {
    if (context&&!loadError) void act('mcp.reload')
    else void refresh()
  }
  const selectedKey = server && serverKey(server)
  const outcome = link && context && link.key===selectedKey
    ? loginOutcome(session.events,context,link.after) : undefined
  const login = outcome==='complete' ? t('codexMcpLoginComplete') : outcome==='failed' ? t('codexMcpLoginFailed') : ''
  return {working,error,message:note || login,reload,
    controls:{
      act, reload, working, busy,
      loginUrl:link && link.key===selectedKey && !login ? link.url : undefined,
      result:result && result.server===selectedKey ? result : undefined,
      clearResult:()=>setResult(undefined),
    },
  }
}

export type McpControls = ReturnType<typeof useMcpActions>['controls']
