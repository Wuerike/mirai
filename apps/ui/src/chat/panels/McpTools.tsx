import {useId,useRef} from 'react'
import type {McpServer} from '@mirai/contracts'
import {Button,Textarea,Notice,Recovery} from '../../ui'
import {t} from '../../settings/text'
import {McpToolIssue} from './McpToolIssue'
import type {McpControls} from './useMcpActions'

export function McpTools({tools,controls}: {tools:McpServer['tools']; controls?:McpControls}) {
  if(!tools.length)return <p className="agent-note">{t('mcpNoTools')}</p>
  return tools.map(tool=><details key={tool.name} className="agent-tool" data-tool-name={tool.name}>
    <summary><code>{tool.name}</code></summary>
    {tool.description&&<p>{tool.description}</p>}
    {tool.schema!==undefined&&<pre>{JSON.stringify(tool.schema,null,2)}</pre>}
    {controls&&tool.readOnly&&<ReadTool controls={controls} tool={tool}/>}
  </details>)
}

function ReadTool({tool,controls}:{tool:McpServer['tools'][number];controls:McpControls}){
  const input=useRef<HTMLTextAreaElement>(null)
  const review=useRef<HTMLButtonElement>(null)
  const id=useId()
  const item=controls.tool(tool)
  if(!item)return null
  async function execute(){
    if(!item||controls.working||item.issue)return
    const button=document.activeElement
    await item.execute()
    const field=input.current
    if(!field||document.activeElement!==button&&document.activeElement!==document.body)return
    requestAnimationFrame(()=>{
      if(document.activeElement!==button&&document.activeElement!==document.body)return
      if(field.getAttribute('aria-invalid')==='true')field.focus()
      else review.current?.focus()
    })
  }
  return <>
    <label>{t('codexMcpArguments')}<Textarea wrapped ref={input} rows={2} value={item.text} spellCheck={false}
      aria-invalid={!!item.invalid} aria-describedby={item.invalid?id:undefined} onChange={event=>item.edit(event.target.value)}/></label>
    {item.invalid&&<Recovery><Notice tone="error" title={tool.name}><p id={id} className="mcp-tool-invalid" role="alert">{t(item.invalid)}</p></Notice></Recovery>}
    <Button data-read-tool disabled={!!item.issue||controls.working&&!item.pending} aria-disabled={controls.working||!!item.issue}
      aria-busy={item.pending} onClick={()=>void execute()}>{t(item.pending?'loading':'codexMcpReadTool')}</Button>
    {item.issue&&<McpToolIssue tool={tool.name} review={review} issue={item.issue} recover={()=>{
      const field=input.current
      const section=field?.closest('details')
      if(section)section.open=true
      item.review()
      field?.focus()
    }}/>}
    {item.stale&&<p data-tool-stale role="status">{t('mcpToolStale')}</p>}
    {item.result&&<pre data-tool-result role="status">{item.result}</pre>}
  </>
}
