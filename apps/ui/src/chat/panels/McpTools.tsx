import { useState } from 'react'
import { isRecord, type Data, type McpServer } from '@mirai/contracts'
import { Button, Textarea } from '../../ui'
import { t } from '../../settings/text'
import type { McpControls } from './useMcpActions'

export function McpTools({tools,controls}: {tools:McpServer['tools']; controls?:McpControls}) {
  if (!tools.length) return <p className="agent-note">{t('mcpNoTools')}</p>
  const result=controls?.result
  return tools.map(tool => (
    <Tool key={tool.name} tool={tool} busy={!!controls?.working} result={result?.key===tool.name ? result.text : undefined}
      run={controls ? args => {void controls.act('mcp.tool',{tool:tool.name,arguments:args},tool.name)} : undefined}/>
  ))
}

function Tool({tool,busy,result,run}: {tool: McpServer['tools'][number]; busy: boolean; result?: string; run?:(args: Data)=>void}) {
  const [args, setArgs] = useState('{}')
  const [error, setError] = useState(false)
  function execute() {
    let input: unknown
    try {input=JSON.parse(args)} catch {setError(true);return}
    if (!isRecord(input)) {setError(true);return}
    setError(false)
    run?.(input)
  }
  return <details className="agent-tool">
    <summary><code>{tool.name}</code></summary>
    {tool.description && <p>{tool.description}</p>}
    {tool.schema!==undefined && <pre>{JSON.stringify(tool.schema,null,2)}</pre>}
    {run && tool.readOnly && <>
      <label>{t('codexMcpArguments')}<Textarea wrapped rows={2} value={args} onChange={event => setArgs(event.target.value)}/></label>
      <Button disabled={busy} onClick={execute}>{t('codexMcpReadTool')}</Button>
      {error && <p role="alert">{t('codexMcpInvalidArguments')}</p>}
      {result && <pre>{result}</pre>}
    </>}
  </details>
}
