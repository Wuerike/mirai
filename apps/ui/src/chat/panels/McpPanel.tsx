import { useRef, useState, type RefObject } from 'react'
import type { Session } from '../../navigation'
import { t } from '../../settings/text'
import { Button } from '../../ui'
import { McpConfiguredDetails } from './McpConfiguredDetails'
import { McpManagedDetails } from './McpManagedDetails'
import { McpServerList, McpServerName, mcpStateLabel } from './McpServerList'
import { McpTools } from './McpTools'
import { Footer, PanelLoading, RefreshButton } from './PanelLayout'
import { serverKey } from './mcpState'
import { useMcpActions } from './useMcpActions'
import { useMcpCatalog } from './useMcpCatalog'

type PanelProps = {session:Session; reconnect?:boolean; insert:(text:string)=>void}

export function McpPanel({session,reconnect,insert}:PanelProps) {
  const reconnectOnOpen=useRef(reconnect===true)
  return <McpSession key={session.connectionRevision} session={session} insert={insert} reconnectOnOpen={reconnectOnOpen}/>
}

type SessionProps = Omit<PanelProps,'reconnect'> & {reconnectOnOpen:RefObject<boolean>}

function McpSession({session,insert,reconnectOnOpen}:SessionProps) {
  const snapshot=useMcpCatalog(session)
  const catalog=snapshot.catalog
  const connection=catalog?.mode==='manage' ? catalog.context.connectionId : catalog?.mode
  return <McpContent key={connection} session={session} insert={insert} snapshot={snapshot} reconnectOnOpen={reconnectOnOpen}/>
}

function McpContent({session,insert,snapshot,reconnectOnOpen}:SessionProps & {snapshot:ReturnType<typeof useMcpCatalog>}) {
  const {catalog,busy,loadError}=snapshot
  const [key,setKey]=useState<string>()
  const servers=catalog?.servers??[]
  const selected=Math.max(0,servers.findIndex(item=>serverKey(item)===key))
  const server=servers[selected]
  const {controls,working,error,message,reload}=useMcpActions(session,snapshot,server,reconnectOnOpen)
  const initialLoading=busy&&!catalog
  const canInsert=catalog?.mode==='configured' && catalog.mcpCommand && !loadError
  const configured=catalog?.mode==='configured'
  return <>
    {error && <p className="agent-note" role="alert">{error}</p>}
    {loadError && <p className="agent-note" role="alert">{loadError}</p>}
    {initialLoading ? <PanelLoading/> : server && catalog ? <div className="agent-split">
      <McpServerList servers={servers} server={server} select={item=>{setKey(serverKey(item));controls.clearResult()}}/>
      <div className="agent-detail" key={serverKey(server)}>
        <h3><McpServerName server={server}/></h3>
        {server.origin && <small>{server.origin}{catalog.mode!=='manage' && ' · '}</small>}
        {server.error && <p role="status">{server.error}</p>}
        {catalog.mode!=='manage' && <small>{mcpStateLabel(server)}</small>}
        {catalog.mode==='configured' && <McpConfiguredDetails name={server.name} profileOnly={catalog.profileOnly}
          busy={busy} insert={canInsert ? insert : undefined}/>}
        {catalog.mode==='inspect' && <McpTools tools={server.tools}/>}
        {catalog.mode==='manage' && <McpManagedDetails server={catalog.servers[selected]} controls={controls}/>}
      </div>
    </div> : catalog && <p className="agent-note">{t(configured?'mcpConfigEmpty':'mcpEmpty')}</p>}
    <Footer message={working ? t('loading') : busy && !initialLoading ? t('refreshing') :
      message || (server&&!configured ? t(servers.length===1?'singleMcpServer':'mcpServers',servers.length) : undefined)}>
      {canInsert&&<Button disabled={busy} onClick={()=>insert('/mcp list')}>{t('copilotMcpList')}</Button>}
      <RefreshButton busy={working||busy} retry={!!(loadError||error)} onClick={reload}/>
    </Footer>
  </>
}
