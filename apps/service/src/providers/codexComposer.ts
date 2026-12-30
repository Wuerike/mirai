import {
  appError, isRecord, mcpToolResult, validMcpArguments, skillReference, skillTokens, validSkillName,
  type CodexMcpServer, type CodexSkill, type Data,
} from '@mirai/contracts'
import {isDeepStrictEqual} from 'node:util'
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
  const source = !plugin && !environmentId && editableSource(config, server.name)
  const settings = object(object(object(config.config).mcp_servers)[server.name])
  return [{
    name: server.name, environmentId, plugin, state: string(server.runtimeStatus), auth: string(server.authStatus),
    origin: string(server.httpOrigin)?.match(/^https?:/i)?.[0].slice(0,-1).toUpperCase(), error: server.toolsError ? 'unavailable' : undefined,
    editable: !!source, ...(source && {version:source.expectedVersion, enabled:settings.enabled !== false}),
    tools: tools(server.tools), resources: resourceEntries(server.resources, 'uri'), templates: resourceEntries(server.resourceTemplates, 'uriTemplate'),
  }]
}

export function readSkills(rpc:Pick<CodexComposerRpc,'request'>,cwd:string,refresh:boolean){
  return rpc.request('skills/list', {cwds: [cwd], forceReload: refresh}).then(result => {
    if(!Array.isArray(result.data))throw unavailable()
    const skills = new Map<string, CodexSkill>()
    let errors=0,validRoots=0
    for(const root of result.data){
      if(!isRecord(root)||!Array.isArray(root.skills)){errors++;continue}
      validRoots++
      if(Array.isArray(root.errors))errors+=root.errors.length
      else if(root.errors!==undefined)errors++
      for(const entry of root.skills){
        if(!isRecord(entry)){errors++;continue}
        if(entry.enabled===false)continue
        const {name,path}=entry
        if(typeof name!=='string'||!validSkillName(name)||typeof path!=='string'||!path.trim()||/[\r\n\0]/.test(path)||
          entry.enabled!==undefined&&entry.enabled!==true||entry.scope!==undefined&&typeof entry.scope!=='string'){
          errors++
          continue
        }
        if(skills.has(path)){
          if(skills.get(path)?.name!==name)errors++
          continue
        }
        skills.set(path,{name,path,scope:string(entry.scope)??'',plugin:string(entry.pluginId),
          description:string(object(entry.interface).shortDescription)??string(entry.shortDescription)??string(entry.description)??''})
      }
    }
    if(result.data.length&&!validRoots)throw unavailable()
    return {skills:[...skills.values()],errors}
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
    const size=usage.modelContextWindow
    this.context=typeof used==='number'&&Number.isSafeInteger(used)&&used>=0?
      {used,window:typeof size==='number'&&Number.isSafeInteger(size)&&size>0?size:undefined}:undefined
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
      if (!Array.isArray(page.data) || page.data.some(item=>!isRecord(item)||!string(item.name)?.trim()) ||
          page.nextCursor != null && typeof page.nextCursor !== 'string') throw unavailable()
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
        this.rpc.request('account/read', {refreshToken: false}).catch(() => undefined),
      ])
      const info=thread.thread
      if(!isRecord(info)||info.id!==this.thread)throw unavailable()
      const kind=object(auth?.account).type
      const account=kind==='chatgpt'||kind==='apiKey'?kind:undefined
      return {threadId:this.thread,cwd:string(info.cwd)??this.cwd,version:string(info.cliVersion),
        account,...(!account&&auth?.account!==null&&{accountUnavailable:true}),
        model:string(info.model),effort:string(info.reasoningEffort),contextUsage:this.context}
    }
    throw unavailable()
  }

  async mcp(action: string, payload: Data, session: CodexMcpSession = {
    threadId: this.thread,
    request: (method, params) => this.rpc.request(method, params),
  }): Promise<Data> {
    const {request, threadId} = session
    const configRead = () => request('config/read', {cwd: this.cwd, includeLayers: true})
    const reload = async () => {
      const result = await request('config/mcpServer/reload')
      if (!isRecord(result) || result.error || result.success === false) throw unavailable()
      return {}
    }
    if (action === 'mcp.list') {
      const [servers, config] = await Promise.all([this.servers(session), configRead().catch(() => ({}))])
      for (const [name, entry] of Object.entries(object(object(object(config).config).mcp_servers))) {
        if (object(entry).enabled === false && !servers.some(server => server.name === name) && name !== this.localMcp && name !== 'mirai')
          servers.push({name, runtimeStatus: 'disabled'})
      }
      const settings = object(config).config
      const partial = !isRecord(settings) || settings.mcp_servers !== undefined && !isRecord(settings.mcp_servers)
      return {...(partial && {partial}), servers: servers.flatMap(server => normalizeServer(server, config))}
    }
    if (action === 'mcp.reload') return reload()

    const name = string(payload.name), environmentId = string(payload.environmentId)
    if (!name || name === this.localMcp || name === 'mirai') throw unavailable()
    if (action === 'mcp.toggle') {
      const config = await configRead()
      const source = editableSource(config, name)
      const settings = object(object(object(config.config).mcp_servers)[name])
      if (!source || environmentId || typeof payload.enabled !== 'boolean' || !Object.keys(settings).length) throw unavailable()
      const enabled = settings.enabled !== false
      if (source.expectedVersion !== payload.expectedVersion || enabled !== payload.expectedEnabled || enabled === payload.enabled)
        throw appError('agentNativeCommandContextChanged')
      const saved = await request('config/value/write', {...source, keyPath: `mcp_servers.${name}.enabled`, value: payload.enabled, mergeStrategy: 'upsert'})
      if (!isRecord(saved) || saved.error || saved.success === false || saved.status && saved.status !== 'ok') throw unavailable()
      return {enabled:payload.enabled,reloaded:await reload().then(()=>true,()=>false)}
    }
    const active = (await this.servers(session, name, environmentId)).find(server => server.name === name &&
      string(server.environmentId) === environmentId)
    if (!active) throw unavailable()
    const target = {threadId, environmentId}
    if (action === 'mcp.login') {
      if (!['notLoggedIn', 'oAuth'].includes(String(active.authStatus)) && active.runtimeStatus !== 'authenticationRequired') throw unavailable()
      const login = await request('mcpServer/oauth/login', {...target, name})
      if (typeof login.authorizationUrl !== 'string' || !/^https?:\/\//i.test(login.authorizationUrl) ||
          /[\s\\]/.test(login.authorizationUrl) || !URL.canParse(login.authorizationUrl)) throw unavailable()
      const url = new URL(login.authorizationUrl)
      const local = url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
      if (url.protocol !== 'https:' && !local || url.username || url.password) throw unavailable()
      return {url: url.href}
    }
    if (action === 'mcp.resource') {
      const uri = string(payload.uri)
      if (!uri || !resourceEntries(active.resources, 'uri').some(resource => resource.uri === uri)) throw unavailable()
      const result = await request('mcpServer/resource/read', {...target, server: name, uri})
      if (result.error || result.isError || !Array.isArray(result.contents) || result.contents.some(item =>
        !isRecord(item) || item.uri !== undefined && item.uri !== uri ||
        item.mimeType !== undefined && typeof item.mimeType !== 'string' ||
        (typeof item.text === 'string') === (typeof item.blob === 'string'))) throw unavailable()
      return {contents:result.contents.map(({text,blob,mimeType})=>({
        ...(typeof text === 'string' ? {text} : {blob}), ...(typeof mimeType === 'string' && {mimeType}),
      }))}
    }
    if (action === 'mcp.tool') {
      const candidates = tools(active.tools).filter(tool => tool.name === payload.tool)
      const tool = candidates[0]
      if (candidates.length !== 1 || !tool.readOnly || active.runtimeStatus !== 'connected' || active.toolsError) throw unavailable()
      if (!isDeepStrictEqual(tool.schema ?? null,payload.expectedSchema)) throw appError('deliveryStateChanged')
      if (!validMcpArguments(payload.arguments,tool.schema)) throw appError('invalidContent')
      const result = await request('mcpServer/tool/call', {...target, server:name, tool:tool.name, arguments:payload.arguments})
      return mcpToolResult(result)
    }
    throw unavailable()
  }
}
