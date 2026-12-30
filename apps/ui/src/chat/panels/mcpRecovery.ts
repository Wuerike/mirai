import {appError,isMcpCatalog,isRecord,type McpServer,type ProviderName,type SessionCommandContext} from '@mirai/contracts'
import type {ActionReport} from '../../tabs/tabRecovery'
import {serverKey} from './mcpState'

export function checkedMcp(value:unknown,provider:ProviderName){
  if(!isMcpCatalog(value))throw appError('invalidResponse')
  const mode=provider==='codex'?'manage':provider==='claude'?'inspect':'configured'
  if(mode!==value.mode||value.mode==='manage'&&(!value.context.connectionId?.trim()||!value.context.threadId?.trim()))
    throw appError('agentNativeCommandContextChanged')
  if(value.partial!==undefined&&typeof value.partial!=='boolean'||value.servers.some(item=>!item.name.trim()||/[\0\r\n]/.test(item.name))||
    new Set(value.servers.map(serverKey)).size!==value.servers.length)throw appError('invalidResponse')
  // A transport label can be useful. Never show the URL, credentials or raw tool errors.
  function clean<T extends McpServer>(item:T){
    const origin=item.origin&&/^(?:stdio|sse|https?)$/i.test(item.origin)?item.origin:undefined
    return {...item,origin,error:item.error?'unavailable':undefined}
  }
  if(value.mode==='manage')return {...value,servers:value.servers.map(clean)}
  return {...value,servers:value.servers.map(clean)}
}

export function checkMcpReload(value:unknown,expected:SessionCommandContext){
  if(!isRecord(value)||value.reloaded!==true||!isRecord(value.context))throw appError('invalidResponse')
  if(value.context.provider!=='codex'||value.context.connectionId!==expected.connectionId||value.context.threadId!==expected.threadId)
    throw appError('agentNativeCommandContextChanged')
}
export function keepMcp(cause:string){
  return ['serviceDisconnected','environmentUnavailable','ETIMEDOUT','ECONNRESET','EBUSY'].includes(cause)
}
export function mcpFailure(provider:ProviderName,cause:string,reload=false):ActionReport{
  const operation=reload?'mcp.reload':provider==='codex'?'mcp.list':'chat.agentMcp'
  return {provider,intent:'mcpPanel',operation,cause,outcome:reload?'unknown':'unavailable',attempts:[{operation,result:'failed'}]}
}
