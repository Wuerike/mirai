import {
  appError, isRecord, skillReference, skillTokens, validSkillName,
  type CodexMcpServer, type CodexSkill, type Data,
} from '@mirai/contracts'
import type { CodexComposerRpc } from './codexComposerRpc'

const records = (value: unknown) => Array.isArray(value) ? value.filter(isRecord) : []
const string = (value: unknown) => typeof value === 'string' ? value : undefined
const object = (value: unknown): Data => isRecord(value) ? value : {}
const unavailable = () => appError('codexComposerUnavailable')

const mcpActions = new Set(['mcp.list', 'mcp.reload', 'mcp.login', 'mcp.toggle', 'mcp.resource', 'mcp.tool'])
export const codexComposerActions = new Set(['skills.list', 'status.read', ...mcpActions])
export const codexComposerReads = new Set(['skills.list', 'status.read', 'mcp.list'])

export interface CodexMcpSession {
  threadId: string
  request: CodexComposerRpc['request']
}

function resourceEntries(value: unknown, field: 'uri' | 'uriTemplate') {
  return records(value).flatMap(entry => typeof entry[field] === 'string' ? [{
    uri: entry[field], name: string(entry.name) ?? entry[field], description: string(entry.description),
  }] : [])
}

function tools(value: unknown) {
  return Object.values(object(value)).filter(isRecord).flatMap(tool => typeof tool.name === 'string' ? [{
    name: tool.name, description: string(tool.description), schema: tool.inputSchema,
    readOnly: object(tool.annotations).readOnlyHint === true && object(tool.annotations).destructiveHint !== true,
  }] : [])
}

function origin(config: Data, server: string) {
  const key = 'mcp_servers.' + server
  const origins = object(config.origins)
  const sources = [origins[key], ...Object.entries(origins).filter(([name]) => name.startsWith(key + '.')).map(([, value]) => value)]
    .filter(isRecord).map(item => object(item.name))
  if (sources.some(item => item.type !== 'user')) return sources.find(item => item.type !== 'user')
  return sources[0]
}

function editableSource(config: Data, server: string) {
  if (!/^[\w-]+$/.test(server) || origin(config, server)?.type !== 'user') return
  const source = origin(config, server)
  const layer = records(config.layers).find(item => object(item.name).type === 'user' &&
    object(item.name).file === source?.file && isRecord(object(object(item.config).mcp_servers)[server]))
  if (typeof source?.file !== 'string' || typeof layer?.version !== 'string' || !layer.version || layer.disabledReason) return
  return {filePath: source.file, expectedVersion: layer.version}
}

function normalizeServer(server: Data, config: Data): CodexMcpServer[] {
  if (typeof server.name !== 'string') return []
  const plugin = string(server.pluginId)
  const environmentId = string(server.environmentId)
  return [{
    name: server.name, environmentId, plugin, state: string(server.runtimeStatus), auth: string(server.authStatus),
    origin: string(server.httpOrigin), error: string(server.toolsError),
    editable: !plugin && !environmentId && !!editableSource(config, server.name),
    tools: tools(server.tools), resources: resourceEntries(server.resources, 'uri'), templates: resourceEntries(server.resourceTemplates, 'uriTemplate'),
  }]
}

export function readSkills(rpc:Pick<CodexComposerRpc,'request'>,cwd:string,refresh:boolean){
  return rpc.request('skills/list', {cwds: [cwd], forceReload: refresh}).then(result => {
    const roots = records(result.data)
    const skills = new Map<string, CodexSkill>()
    for (const entry of roots.flatMap(row => records(row.skills))) {
      const {name, path} = entry
      if (entry.enabled === false || typeof name !== 'string' || !validSkillName(name) || typeof path !== 'string' || !path) continue
      skills.set(path, {name, path, scope: string(entry.scope) ?? '',
        plugin: string(entry.pluginId), description: string(object(entry.interface).shortDescription) ??
          string(entry.shortDescription) ?? string(entry.description) ?? ''})
    }
    return {skills: [...skills.values()], errors: roots.reduce((sum, row) => sum + records(row.errors).length, 0)}
  })
}

export class CodexComposerData {
  private catalog?: Promise<{skills: CodexSkill[]; errors: number}>
  private catalogAt = 0
  private context?: {used:number;window?:number}

  constructor(private rpc: Pick<CodexComposerRpc,'request'>, private thread: string, private cwd: string, private localMcp: string) {}

  invalidateSkills() { this.catalogAt = 0; this.catalog = undefined }

  tokenUsage(value: unknown) {
    const usage=object(value)
    const used=object(usage.last).totalTokens
    if(typeof used==='number')this.context={used,window:typeof usage.modelContextWindow==='number'?usage.modelContextWindow:undefined}
  }

  skills(refresh = false) {
    if (!refresh && this.catalog && Date.now() - this.catalogAt < 300_000) return this.catalog
    this.catalogAt = Date.now()
    const catalog = readSkills(this.rpc,this.cwd,refresh).catch(error => {
      if (this.catalog === catalog) this.invalidateSkills()
      throw error
    })
    this.catalog = catalog
    return catalog
  }

  async prompt(text: string) {
    const tokens = skillTokens(text)
    if (!tokens.some(token => token.path)) return text
    const {skills} = await this.skills()
    let result = '', offset = 0
    for (const token of tokens) {
      if (!token.path) continue
      const skill = skills.find(item => item.name.toLowerCase() === token.name.toLowerCase() && item.path === token.path)
      if (!skill) throw appError('codexSkillUnavailable', token.name)
      result += text.slice(offset, token.start) + skillReference(token.name, skill.path)
      offset = token.end
    }
    return result + text.slice(offset)
  }

  private async servers({request, threadId}: CodexMcpSession, serverName?: string, environmentId?: string) {
    const result: Data[] = []
    const cursors = new Set<string>()
    let cursor: string | undefined
    do {
      const page = await request('mcpServerStatus/list', {threadId, detail: 'full', cursor,
        ...(serverName && {serverName, environmentId})})
      result.push(...records(page.data).filter(server => server.name !== this.localMcp && server.name !== 'mirai'))
      cursor = string(page.nextCursor)
      if (cursor && (cursors.has(cursor) || cursors.size >= 100)) throw unavailable()
      if (cursor) cursors.add(cursor)
    } while (cursor)
    return result
  }

  async read(action: string, payload: Data): Promise<Data> {
    if (action === 'skills.list') return this.skills(payload.refresh === true)
    if (action === 'status.read') {
      const [thread, auth] = await Promise.all([
        this.rpc.request('thread/read', {threadId: this.thread, includeTurns: false}),
        this.rpc.request('account/read', {refreshToken: false}).catch(() => ({})),
      ])
      const info = object(thread.thread)
      return {threadId: this.thread, cwd: string(info.cwd) ?? this.cwd, version: string(info.cliVersion),
        account: string(object(object(auth).account).type), model: string(info.model), effort: string(info.reasoningEffort),contextUsage:this.context}
    }
    throw unavailable()
  }

  async mcp(action: string, payload: Data, session: CodexMcpSession = {
    threadId: this.thread,
    request: (method, params) => this.rpc.request(method, params),
  }): Promise<Data> {
    const {request, threadId} = session
    const configRead = () => request('config/read', {cwd: this.cwd, includeLayers: true})
    const reload = () => request('config/mcpServer/reload')
    if (action === 'mcp.list') {
      const [servers, config] = await Promise.all([this.servers(session), configRead().catch(() => ({}))])
      for (const [name, entry] of Object.entries(object(object(object(config).config).mcp_servers))) {
        if (object(entry).enabled === false && !servers.some(server => server.name === name) && name !== this.localMcp && name !== 'mirai')
          servers.push({name, runtimeStatus: 'disabled'})
      }
      return {servers: servers.flatMap(server => normalizeServer(server, config))}
    }
    if (action === 'mcp.reload') return reload()

    const name = string(payload.name), environmentId = string(payload.environmentId)
    if (!name || name === this.localMcp || name === 'mirai') throw unavailable()
    if (action === 'mcp.toggle') {
      const config = await configRead()
      const source = editableSource(config, name)
      const settings = object(object(object(config.config).mcp_servers)[name])
      if (!source || environmentId || typeof payload.enabled !== 'boolean' || !Object.keys(settings).length) throw unavailable()
      if ((settings.enabled !== false) === payload.enabled) return {}
      await request('config/value/write', {...source, keyPath: `mcp_servers.${name}.enabled`, value: payload.enabled, mergeStrategy: 'upsert'})
      return reload()
    }
    const active = (await this.servers(session, name, environmentId)).find(server => server.name === name &&
      string(server.environmentId) === environmentId)
    if (!active) throw unavailable()
    const target = {threadId, environmentId}
    if (action === 'mcp.login') {
      if (!['notLoggedIn', 'oAuth'].includes(String(active.authStatus)) && active.runtimeStatus !== 'authenticationRequired') throw unavailable()
      const login = await request('mcpServer/oauth/login', {...target, name})
      const url = new URL(String(login.authorizationUrl))
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw unavailable()
      return {url: url.href}
    }
    if (action === 'mcp.resource') {
      const uri = string(payload.uri)
      if (!uri || !resourceEntries(active.resources, 'uri').some(resource => resource.uri === uri)) throw unavailable()
      return request('mcpServer/resource/read', {...target, server: name, uri})
    }
    if (action === 'mcp.tool' && isRecord(payload.arguments) && tools(active.tools).some(tool => tool.name === payload.tool && tool.readOnly))
      return request('mcpServer/tool/call', {...target, server: name, tool: payload.tool, arguments: payload.arguments})
    throw unavailable()
  }
}
