import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from 'react'
import { command,type McpServer } from '@mirai/contracts'
import type { Session } from '../../navigation'
import { t } from '../../settings/text'
import {mcpToolController,readableTool} from './mcpToolRecovery'
import { detailCall } from '../../projects/projectDetails'
import { classify } from '../../tabs/tabRecovery'
import { checkMcpReload } from './mcpRecovery'
import {useMcpAccess} from './useMcpAccess'
import { serverKey } from './mcpState'
import type { useMcpCatalog } from './useMcpCatalog'

/** The panel remounts this hook when the managed connection changes. */
export function useMcpActions(session:Session, snapshot:ReturnType<typeof useMcpCatalog>,
  server:McpServer|undefined, reconnectOnOpen:RefObject<boolean>) {
  const {catalog,busy,loadError,refresh}=snapshot
  const selectedKey=server&&serverKey(server)
  const access=useMcpAccess(session,snapshot,selectedKey)
  const context=catalog?.mode==='manage' ? catalog.context : undefined
  const [controller]=useState(()=>mcpToolController(session.target,req=>window.mirai!.command(req)))
  const toolState=useSyncExternalStore(controller.subscribe,controller.snapshot)
  const [reloading, setWorking] = useState(false)
  const working=reloading||!!toolState.pending
  const [reloadError,setReloadError]=useState<string>()
  const [note, setNote] = useState('')
  const act = useCallback(async () => {
    if (working || access.working || busy || reloadError || loadError || !context || catalog?.partial) return
    setWorking(true)
    setNote('')
    try {
      const request=command('chat.codexComposer',session.target,{action:'mcp.reload',connectionId:context.connectionId})
      checkMcpReload(await detailCall(req=>window.mirai!.command(req),request),context)
      setNote(t('codexMcpReloaded'))
      await refresh()
    } catch (cause) {
      setReloadError(classify(cause))
    }finally {setWorking(false)}
  }, [working,access.working,busy,reloadError,loadError,catalog?.partial,context,refresh,session.target])
  useEffect(() => {
    if (!reconnectOnOpen.current || busy) return
    if(loadError||catalog?.partial){reconnectOnOpen.current=false;return}
    if(!context)return
    reconnectOnOpen.current = false
    void act()
  }, [act, busy, context, reconnectOnOpen,loadError,catalog?.partial])
  async function verify(){
    if(busy||working)return
    setNote('')
    await refresh()
    setReloadError(undefined)
  }
  function reload() {
    if (context&&!loadError&&!reloadError&&!catalog?.partial) void act()
    else void verify()
  }
  return {working:working||access.working,reloadError,verify,message:note,reload,
    controls:{
      reload,access,working:working||access.working||busy||!!reloadError||!!loadError||!!catalog?.partial,busy,
      tool:(tool:McpServer['tools'][number])=>server&&context&&readableTool(server,tool)?controller.bind(server,tool,context):undefined,
    },
  }
}

export type McpControls = ReturnType<typeof useMcpActions>['controls']
