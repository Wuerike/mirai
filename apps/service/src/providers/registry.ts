import { Claude, type ClaudeTransport } from './claude'
import type { ProviderRegistry } from './provider'

export function providerRegistry(transport?:ClaudeTransport):ProviderRegistry {
  return {claude:(cwd,emit,permissions)=>new Claude(cwd,emit,permissions,transport)}
}
