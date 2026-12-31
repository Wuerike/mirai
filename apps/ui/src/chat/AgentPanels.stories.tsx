import {McpToolIssue} from './panels/McpToolIssue'
import {McpAccessIssue} from './panels/McpAccessIssue'
import {McpIssue} from './panels/McpIssue'
import {SkillsIssue} from './panels/SkillsIssue'
import {StatusIssue} from './panels/StatusIssue'
import {useState} from 'react'

export default {title:'Composições'}

export function RecuperacaoDoStatus(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<StatusIssue
      issue={{intent:'statusPanel',operation:'status.read',cause:'codexSessionUnavailable',outcome:'unavailable',
        attempts:[{operation:'status.read',result:'failed'}]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDeHabilidades(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>
    {ready?<p data-ready role="status">Mirai</p>:<SkillsIssue partial={2}
      issue={{intent:'skillsPanel',operation:'skills.list',provider:'codex',cause:'codexSkillUnavailable',outcome:'unavailable',
        attempts:[{operation:'skills.list',result:'failed'}]}}
      recover={()=>setReady(true)}/>}
  </section>
}

export function RecuperacaoDoCatalogoMcp(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <McpIssue issue={{intent:'mcpPanel',operation:'mcp.list',cause:'agentMcpReadFailed',provider:'codex',outcome:'unavailable',attempts:[{operation:'mcp.list',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}

export function RecuperacaoDoLoginMcp(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <McpAccessIssue issue={{intent:'mcpPanel',operation:'mcp.toggle',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'mcp.toggle',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
export function RecuperacaoDaFerramentaMcp(){
  const [ready,setReady]=useState(false)
  return <section style={{maxWidth:320}}>{ready?<p data-ready role="status">Mirai</p>:
    <McpToolIssue tool="lookup" issue={{intent:'mcpPanel',operation:'mcp.tool',cause:'serviceDisconnected',outcome:'unknown',attempts:[{operation:'mcp.tool',result:'failed'}]}} recover={()=>setReady(true)}/>}</section>
}
