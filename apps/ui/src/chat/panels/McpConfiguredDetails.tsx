import { Button } from '../../ui'
import { t } from '../../settings/text'

export function McpConfiguredDetails({name,profileOnly,busy,insert}: {
  name:string; profileOnly:boolean; busy:boolean; insert?:(text:string)=>void
}) {
  return <>
    {insert&&/^[a-z0-9_.:-]+$/i.test(name)&&<div className="agent-actions">
      <Button disabled={busy} onClick={()=>insert('/mcp show '+name)}>{t('copilotMcpShow')}</Button>
    </div>}
    <p>{t(profileOnly?'mcpProfileOnly':'mcpConfigOnly')}</p>
  </>
}
