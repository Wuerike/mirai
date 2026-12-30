import {appError,isRecord,type CodexMcpServer,type SessionCommandContext,type Data} from '@mirai/contracts'
import type {ActionReport} from '../../tabs/tabRecovery'
import {serverKey} from './mcpState'

type McpAction='mcp.login'|'mcp.toggle'|'mcp.resource'
export function mcpAccessFailure(operation:McpAction,cause:string,outcome:ActionReport['outcome'],previous?:ActionReport):ActionReport{
  const attempts:ActionReport['attempts']=previous?[...previous.attempts.slice(-7),{operation:'mcp.list',result:outcome==='unknown'?'failed':'ok'}]:
    [{operation,result:'failed'}]
  return {intent:'mcpPanel',provider:'codex',operation,cause,outcome,attempts}
}

export function checkMcpContext(response:Data,expected:SessionCommandContext){
  const context=response?.context
  if(!isRecord(context)||context.provider!=='codex'||context.threadId!==expected.threadId||context.connectionId!==expected.connectionId)
    throw appError('agentNativeCommandContextChanged')
}

export function mcpLoginUrl(raw:unknown){
  if(typeof raw==='string'&&/^https?:\/\//i.test(raw)&&!/[\s\\]/.test(raw)){
    try{
      const url=new URL(raw)
      if(!url.username&&!url.password&&(url.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(url.hostname)))return url.href
    }catch{}
  }
  throw appError('invalidResponse')
}

export function mcpResourceText(value:Data,uri:string){
  const {contents}=value
  if(!Array.isArray(contents)||value.isError||value.error)throw appError('invalidResponse')
  return contents.map(item=>{
    if(!isRecord(item)||item.uri!==undefined&&item.uri!==uri||item.mimeType!==undefined&&typeof item.mimeType!=='string'||
      (typeof item.text==='string')===(typeof item.blob==='string'))throw appError('invalidResponse')
    if(typeof item.text==='string')return item.text
    if(typeof item.blob==='string'&&item.blob.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(item.blob))return item.blob
    throw appError('invalidResponse')
  }).join('\n')
}

export function mcpToggleOutcome(before:CodexMcpServer,after?:CodexMcpServer){
  if(!after||serverKey(before)!==serverKey(after)||!after.editable||typeof after.enabled!=='boolean'||!after.version)
    return 'changed'
  if(after.enabled!==before.enabled)return 'applied'
  return after.version===before.version?'unchanged':'changed'
}
