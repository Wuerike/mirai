import { useState } from 'react'
import type { CodexMcpServer } from '@mirai/contracts'
import { Button, SegmentedControl } from '../../ui'
import { t } from '../../settings/text'
import type { McpControls } from './useMcpActions'
import { McpTools } from './McpTools'

type McpTab = 'tools' | 'resources' | 'config'
const tabs = {tools:'tools',resources:'codexMcpResources',config:'codexMcpConfig'} as const

export function McpManagedDetails({server,controls}: {server:CodexMcpServer; controls:McpControls}) {
  const [tab, setTab] = useState<McpTab>('tools')
  const {working,busy,act,reload,loginUrl,result,clearResult}=controls
  return <>
    <div className="agent-actions">
      {server.state==='failed' && <Button disabled={working||busy} onClick={reload}>{t('codexMcpReconnect')}</Button>}
      {(server.state==='authenticationRequired' || server.auth==='oAuth' || server.auth==='notLoggedIn') &&
        <Button disabled={working} onClick={() => void act('mcp.login')}>{t('codexMcpLogin')}</Button>}
      {loginUrl && <a href={loginUrl} target="_blank" rel="noreferrer">{t('codexMcpOpenLogin')}</a>}
    </div>
    <div className="agent-tabs">
      <SegmentedControl wrap label={t('codexMcpConfig')} value={tab}
        options={(Object.keys(tabs) as McpTab[]).map(value=>({value,label:t(tabs[value])}))}
        onChange={item=>{setTab(item);clearResult()}}/>
    </div>
    {tab==='config' ? <>
      <dl className="agent-facts">
        <dt>{t('codexMcpOrigin')}</dt><dd>{server.plugin || (server.editable?t('codexMcpProfile'):t('codexMcpManaged'))}</dd>
        {server.origin && <><dt>{t('codexMcpTransport')}</dt><dd>{server.origin}</dd></>}
      </dl>
      {server.editable && <div className="agent-actions"><Button disabled={working} onClick={() => void act('mcp.toggle',{enabled:server.state==='disabled'})}>{t(server.state==='disabled'?'codexMcpEnable':'codexMcpDisable')}</Button>
        <small>{t('codexMcpProfileChange')}</small></div>}
    </> : tab==='tools' ? <McpTools tools={server.tools} controls={controls}/> : <>
      {server.resources.map(resource => <details className="agent-tool" key={resource.uri}><summary>{resource.name}</summary>
        <code>{resource.uri}</code>{resource.description && <p>{resource.description}</p>}
        <div className="agent-actions"><Button disabled={working} onClick={() => void act('mcp.resource',{uri:resource.uri},resource.uri)}>{t('codexMcpReadResource')}</Button></div>
        {result?.key===resource.uri && <pre>{result.text}</pre>}
      </details>)}
      {server.templates.map(resource => <details className="agent-tool" key={resource.uri}><summary>{resource.name}</summary>
        <small>{t('codexMcpTemplate')}</small> <code>{resource.uri}</code>{resource.description && <p>{resource.description}</p>}
      </details>)}
      {!server.resources.length&&!server.templates.length&&<p className="agent-note">{t('codexMcpNoResources')}</p>}
    </>}
  </>
}
