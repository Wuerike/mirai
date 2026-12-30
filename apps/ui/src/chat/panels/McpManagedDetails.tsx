import { useRef,useState } from 'react'
import type { CodexMcpServer } from '@mirai/contracts'
import { Button, SegmentedControl } from '../../ui'
import { t } from '../../settings/text'
import type { McpControls } from './useMcpActions'
import { McpAccessIssue } from './McpAccessIssue'
import { McpTools } from './McpTools'

type McpTab = 'tools' | 'resources' | 'config'
const tabs = {tools:'tools',resources:'codexMcpResources',config:'codexMcpConfig'} as const

export function McpManagedDetails({server,controls}: {server:CodexMcpServer; controls:McpControls}) {
  const [tab, setTab] = useState<McpTab>('tools')
  const {working,busy,reload,access}=controls
  const {issue,loginUrl,loginComplete,resource:reading}=access
  const owner=useRef<HTMLDivElement>(null)
  async function run(action:Parameters<typeof access.run>[0],uri?:string){
    await access.run(action,uri)
    requestAnimationFrame(()=>{
      if(document.activeElement!==document.body)return
      const detail=owner.current?.closest('.agent-detail')
      const target=detail?.closest('.agent-panel')?.querySelector<HTMLElement>('.mcp-access-issue button')??
        detail?.querySelector<HTMLElement>(uri?'details[open] [data-read-resource]':action==='mcp.login'?'a[href],[data-mcp-login]:enabled':
          '[data-mcp-toggle]:enabled,[data-mcp-login]:enabled')
      target?.focus()
    })
  }
  const recovery=issue&&<McpAccessIssue issue={issue} busy={working} recover={()=>void run('verify')}/>
  return <>
    <div ref={owner} className="agent-actions">
      {server.state==='failed' && <Button disabled={working||busy} onClick={reload}>{t('codexMcpReconnect')}</Button>}
      {(server.state==='authenticationRequired' || server.auth==='oAuth' || server.auth==='notLoggedIn') &&
        <Button data-mcp-login disabled={working||!!issue||!!loginUrl} onClick={() => void run('mcp.login')}>{t('codexMcpLogin')}</Button>}
      {loginUrl&&<>
        <a href={loginUrl} target="_blank" rel="noreferrer">{t('codexMcpOpenLogin')}</a>
        <Button data-check-login disabled={working} onClick={()=>void run('verify')}>{t('composerCheck')}</Button>
      </>}
    </div>
    {loginComplete&&<p data-login-complete role="status">{t('codexMcpLoginComplete')}</p>}
    {(issue?.operation!=='mcp.toggle'||tab!=='config')&&recovery}
    <div className="agent-tabs">
      <SegmentedControl wrap label={t('codexMcpConfig')} value={tab}
        options={(Object.keys(tabs) as McpTab[]).map(value=>({value,label:t(tabs[value])}))}
        onChange={setTab}/>
    </div>
    {tab==='config' ? <>
      <dl className="agent-facts">
        <dt>{t('codexMcpOrigin')}</dt><dd>{server.plugin || (server.editable?t('codexMcpProfile'):t('codexMcpManaged'))}</dd>
        {server.origin && <><dt>{t('codexMcpTransport')}</dt><dd>{server.origin}</dd></>}
      </dl>
      {server.editable && <div className="agent-actions"><Button data-mcp-toggle disabled={working||!!issue||!!loginUrl} onClick={() => void run('mcp.toggle')}>{t(!server.enabled?'codexMcpEnable':'codexMcpDisable')}</Button>
        <small>{t('codexMcpProfileChange')}</small></div>}
      {issue?.operation==='mcp.toggle'&&recovery}
    </> : tab==='tools' ? <McpTools tools={server.tools} controls={controls}/> : <>
      {server.resources.map(resource => <details className="agent-tool" key={resource.uri}><summary>{resource.name}</summary>
        <code>{resource.uri}</code>{resource.description && <p>{resource.description}</p>}
        <div className="agent-actions"><Button data-read-resource disabled={working||!!issue} onClick={() => void run('mcp.resource',resource.uri)}>{t('codexMcpReadResource')}</Button></div>
        {reading?.uri===resource.uri&&(reading.issue?<McpAccessIssue issue={reading.issue} busy={working||!!issue}
          recover={()=>void run('mcp.resource',resource.uri)}/>:<pre data-resource-result>{reading.text||t('mcpResourceEmpty')}</pre>)}
      </details>)}
      {server.templates.map(resource => <details className="agent-tool" key={resource.uri}><summary>{resource.name}</summary>
        <small>{t('codexMcpTemplate')}</small> <code>{resource.uri}</code>{resource.description && <p>{resource.description}</p>}
      </details>)}
      {!server.resources.length&&!server.templates.length&&<p className="agent-note">{t('codexMcpNoResources')}</p>}
    </>}
  </>
}
