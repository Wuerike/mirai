import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Session } from '../../navigation'
import { t } from '../../settings/text'
import { Button } from '../../ui'
import { McpIssue } from './McpIssue'
import { mcpFailure } from './mcpRecovery'
import { McpConfiguredDetails } from './McpConfiguredDetails'
import { McpManagedDetails } from './McpManagedDetails'
import { McpServerList, McpServerName, mcpStateLabel,serverProblem } from './McpServerList'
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
  const connection=catalog?.mode==='manage' ? JSON.stringify([catalog.context.connectionId,catalog.context.threadId]) : catalog?.mode
  return <McpContent key={connection} session={session} insert={insert} snapshot={snapshot} reconnectOnOpen={reconnectOnOpen}/>
}

function McpContent({session,insert,snapshot,reconnectOnOpen}:SessionProps & {snapshot:ReturnType<typeof useMcpCatalog>}) {
  const {catalog,busy,loadError}=snapshot
  const [key,setKey]=useState<string>()
  const servers=catalog?.servers??[]
  const selected=Math.max(0,servers.findIndex(item=>serverKey(item)===key))
  const server=servers[selected]
  const {controls,working,message,reload,reloadError,verify}=useMcpActions(session,snapshot,server,reconnectOnOpen)
  const owner=useRef<HTMLDivElement>(null)
  const provider=session.provider??'claude'
  const stale=!!(loadError||reloadError)&&!!catalog
  const partial=!!catalog?.partial&&!stale
  const issue=reloadError?mcpFailure(provider,reloadError,true):loadError||partial?mcpFailure(provider,loadError??'agentMcpReadFailed'):undefined
  const problem=server&&!stale&&serverProblem(server)
  useLayoutEffect(()=>{
    if(issue&&document.activeElement===document.body)
      owner.current?.closest('.agent-panel')?.querySelector<HTMLButtonElement>('.mcp-issue button')?.focus()
  },[issue])
  async function recover(){
    const panel=owner.current?.closest('.agent-panel')
    await verify()
    requestAnimationFrame(()=>{
      if(document.activeElement===document.body)panel?.querySelector<HTMLButtonElement>('.mcp-issue button,[aria-selected=true],footer button')?.focus()
    })
  }
  const initialLoading=busy&&!catalog
  const canInsert=catalog?.mode==='configured' && catalog.mcpCommand && !issue
  const configured=catalog?.mode==='configured'
  return <>
    <div ref={owner} hidden/>
    {issue&&<McpIssue issue={issue} partial={partial} stale={stale} busy={working||busy} recover={()=>void recover()}/>}
    {initialLoading ? <PanelLoading/> : server && catalog ? <div className="agent-split" data-stale={stale}>
      <McpServerList servers={servers} server={server} select={item=>setKey(serverKey(item))}/>
      <div className="agent-detail" key={serverKey(server)}>
        <h3><McpServerName server={server}/></h3>
        {server.origin && <small>{server.origin} · </small>}
        <small data-mcp-state={server.state??'unknown'}>{mcpStateLabel(server)}</small>
        {problem&&<McpIssue issue={mcpFailure(provider,problem)} server busy={working||busy} recover={()=>void recover()}/>}
        {catalog.mode==='configured' && <McpConfiguredDetails name={server.name} profileOnly={catalog.profileOnly}
          busy={busy} insert={canInsert ? insert : undefined}/>}
        {catalog.mode==='inspect' && <McpTools tools={server.tools}/>}
        {catalog.mode==='manage' && !stale && <McpManagedDetails server={catalog.servers[selected]} controls={controls}/>}
      </div>
    </div> : catalog&&!issue&&<p data-empty-mcp className="agent-note">{t(configured?'mcpConfigEmpty':'mcpEmpty')}
      {configured&&catalog.profileOnly&&<> {t('mcpProfileOnly')}</>}</p>}
    {!issue&&<Footer message={working ? t('loading') : busy && !initialLoading ? t('refreshing') :
      message || (server&&!configured ? t(servers.length===1?'singleMcpServer':'mcpServers',servers.length) : undefined)}>
      {canInsert&&<Button disabled={busy} onClick={()=>insert('/mcp list')}>{t('copilotMcpList')}</Button>}
      <RefreshButton busy={working||busy} retry={false} onClick={reload}/>
    </Footer>}
  </>
}
