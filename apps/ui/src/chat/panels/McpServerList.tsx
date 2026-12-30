import type { McpServer, TextKey } from '@mirai/contracts'
import { t } from '../../settings/text'
import { serverKey } from './mcpState'

const states: Record<string, TextKey> = {configured:'mcpConfigured',connected:'mcpConnected', starting:'mcpStarting', notStarted:'mcpNotStarted',
  authenticationRequired:'mcpAuth', failed:'mcpFailed', cancelled:'mcpCancelled', disabled:'mcpDisabled'}
export function mcpStateLabel(server: McpServer) {
  return t(server.state&&Object.hasOwn(states,server.state)?states[server.state]:'mcpUnknown')
}

export function serverProblem(server:McpServer){
  if(server.state==='failed'||server.state==='cancelled')return 'mcpServerFailed'
  if(server.error)return 'mcpServerTools'
  if(!server.state||!Object.hasOwn(states,server.state))return 'mcpServerUnknown'
}

export function McpServerName({server}: {server: McpServer}) {
  const label = mcpStateLabel(server)
  return <span className="agent-mcp-name">
    <span className="agent-mcp-dot" data-state={server.state} role="img" aria-label={label} title={label}/>
    <span>{server.name}</span>
  </span>
}

export function McpServerList({servers,server,select}: {
  servers:McpServer[]; server:McpServer; select:(item:McpServer)=>void
}) {
  return <div className="agent-list" role="listbox" aria-label={t('composerMcp')}>
    {servers.map(item => <button key={serverKey(item)} type="button" role="option" aria-selected={server===item} onClick={() => select(item)}
      onKeyDown={event => {
        if (!['ArrowDown','ArrowUp'].includes(event.key)) return
        event.preventDefault()
        const neighbor = event.key==='ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling
        if (neighbor instanceof HTMLButtonElement) neighbor.focus()
      }}>
      <strong><McpServerName server={item}/></strong>
    </button>)}
  </div>
}
