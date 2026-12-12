import { Codex } from './codex'
import { Claude, type ClaudeTransport } from './claude'
import type { ProviderRegistry } from './provider'

export function providerRegistry(transport?:ClaudeTransport):ProviderRegistry {
  return {codex:(cwd,emit,p)=>new Codex(cwd,emit,p),claude:(cwd,emit,permissions)=>new Claude(cwd,emit,permissions,transport)}
}
