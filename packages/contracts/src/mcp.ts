import { isRecord, type Data, type SessionCommandContext } from './protocol.ts'

export interface McpServer {
  name: string
  state?: string
  origin?: string
  error?: string
  environmentId?: string
  tools: { name: string; description?: string; schema?: unknown; readOnly: boolean }[]
}

export interface CodexMcpServer extends McpServer {
  auth?: string
  plugin?: string
  editable: boolean
  resources: { uri: string; name: string; description?: string }[]
  templates: { uri: string; name: string; description?: string }[]
}

export type McpCatalog =
  | {mode:'configured'; servers:McpServer[]; mcpCommand:boolean; profileOnly:boolean}
  | {mode:'inspect'; servers:McpServer[]}
  | {mode:'manage'; servers:CodexMcpServer[]; context:SessionCommandContext}

function optionalStrings(value:Data, keys:string[]) {
  return keys.every(key => value[key] === undefined || typeof value[key] === 'string')
}

function isServer(value:unknown): value is McpServer {
  return isRecord(value) && typeof value.name === 'string' &&
    optionalStrings(value, ['state','origin','error','environmentId']) &&
    Array.isArray(value.tools) && value.tools.every(tool =>
      isRecord(tool) && typeof tool.name === 'string' && typeof tool.readOnly === 'boolean' &&
      optionalStrings(tool, ['description']))
}

function isResource(value:unknown) {
  return isRecord(value) && typeof value.name === 'string' && typeof value.uri === 'string' &&
    optionalStrings(value, ['description'])
}

function isManagedServer(value:unknown): value is CodexMcpServer {
  return isRecord(value) && isServer(value) && typeof value.editable === 'boolean' &&
    optionalStrings(value, ['auth','plugin']) &&
    Array.isArray(value.resources) && value.resources.every(isResource) &&
    Array.isArray(value.templates) && value.templates.every(isResource)
}

export function isMcpCatalog(value:unknown): value is McpCatalog {
  if (!isRecord(value) || !Array.isArray(value.servers)) return false
  switch (value.mode) {
    case 'configured': return typeof value.mcpCommand === 'boolean' && typeof value.profileOnly === 'boolean' &&
      value.servers.every(isServer)
    case 'inspect': return value.servers.every(isServer)
    case 'manage': return isRecord(value.context) && value.context.provider === 'codex' &&
      typeof value.context.connectionId === 'string' && typeof value.context.threadId === 'string' &&
      value.servers.every(isManagedServer)
    default: return false
  }
}
