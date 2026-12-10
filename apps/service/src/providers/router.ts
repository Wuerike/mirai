import type { AccessMode } from '@mirai/contracts'
import { Codex,type ProviderEvent } from './codex'
import { Claude,type ClaudeTransport } from './claude'

export type ProviderName='codex'|'claude'
export function sessionProvider(value:unknown):ProviderName {
  if (value==='claude' || value==='codex') return value
  if (value===undefined) return 'codex'
  throw Error('Provedor desconhecido')
}
export type Provider=Codex|Claude

export function providerFor(provider:ProviderName,cwd:string,receive:(event:ProviderEvent)=>void,restricted:boolean,
  codexExecutable?:string,claudeTransport?:ClaudeTransport,accessMode?:AccessMode):Provider {
  return provider==='claude' ? new Claude(cwd,receive,restricted,claudeTransport,accessMode) : new Codex(cwd,receive,codexExecutable,restricted,accessMode)
}
