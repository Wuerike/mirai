import { appError, errorFields, type Locale, type Message } from "@mirai/contracts"
import { command, type Data, parseCommand, parseEvent, type StreamUpdate } from '@mirai/contracts'
import { isAbsolute } from 'node:path'
import type { LineClient } from '../../service/src/client'
import type { BrowserWindow } from 'electron'

export interface Environment { id: string; connect: () => Promise<LineClient>; reveal?: (path:string) => Promise<void> }

export function focusWindow(owner:BrowserWindow|null) {
  if(!owner)return
  if(owner.isMinimized())owner.restore()
  owner.show()
  owner.focus()
}

export function windowOptions(preload: string, locale:Locale='en', defaultLocale:Locale=locale) {
  return { width: 1280, height: 840, minWidth: 500, minHeight: 480,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' as const : 'hidden' as const,
    titleBarOverlay: { height: 32 },
    webPreferences: { preload, additionalArguments:['--mirai-locale='+locale,'--mirai-default-locale='+defaultLocale], sandbox: true, contextIsolation: true, nodeIntegration: false } }
}
export function assertSender(frame: { url: string } | null, mainFrame: { url: string }, url: string) {
  if (!frame || frame !== mainFrame || frame.url.split('#')[0] !== url) throw appError('invalidIpcOrigin')
  return true
}

export class Gateway {
  private clients = new Map<string, Promise<LineClient>>()
  private preparing = false

  constructor(private environments: Environment[]) {}
  async commandResult(input: unknown, language?: Locale): Promise<{ok:true; result:Data} | {ok:false; error:string; issue?:Message}> {
    try { return {ok:true, result:await this.request(input, language)} }
    catch (error) { return {ok:false, ...errorFields(error)} }
  }

  async request(input: unknown, language?: Locale): Promise<Data> {
    const req = parseCommand(input)
    if (language && (req.action === 'chat.send' || req.action === 'chat.answer'))
      req.payload = { ...req.payload, displayLocale: language }
    if (req.action.startsWith('updates.') || req.action==='files.revealPath') throw appError('invalidAccess')
    if (req.action === 'desktop.environments' && req.target.environmentId === 'desktop') {
      return { environments: this.environments.map(({ id }) => ({ id })) }
    }
    const env = this.environments.find(item => item.id === req.target.environmentId)
    if (!env) throw appError('environmentUnavailable')
    if (this.preparing) throw appError('operationInProgress')
    let connecting = this.clients.get(env.id)
    if (!connecting) {
      connecting = env.connect()
      this.clients.set(env.id, connecting)
    }
    let client: LineClient | undefined
    try {
      client = await connecting
      if (this.preparing) throw appError('operationInProgress')
      if(req.action==='files.reveal' && env.reveal){
        const {path}=await client.request({...req,action:'files.revealPath'})
        if(typeof path!=='string' || !isAbsolute(path))throw appError('invalidPath')
        await env.reveal(path)
        return {}
      }
      return await client.request(req)
    } catch (error) {
      if ((!client || client.disconnected) && this.clients.get(env.id) === connecting) this.clients.delete(env.id)
      throw error
    }
  }

  private async updateRequest(client:LineClient, action:string, payload:Data={}) {
    const timer=setTimeout(()=>client.close(),15_000)
    try {
      return await client.request(command(action,{environmentId:'local'},payload))
    } finally {
      clearTimeout(timer)
    }
  }

  async updateStatus() {
    const client=await this.clients.get('local')
    if(!client || this.preparing)throw appError('serviceDisconnected')
    const {turns,terminals,otherClient}=await this.updateRequest(client,'updates.status')
    if(typeof turns!=='number' || !Number.isSafeInteger(turns) || turns<0 ||
      typeof terminals!=='number' || !Number.isSafeInteger(terminals) || terminals<0 ||
      typeof otherClient!=='boolean')throw appError('invalidResponse')
    return {turns,terminals,otherClient}
  }

  async reserveUpdate() {
    if(this.preparing)throw appError('operationInProgress')
    this.preparing=true
    const connection=this.clients.get('local')
    let client:LineClient|undefined
    const resume=()=>{
      if((!client || client.disconnected) && this.clients.get('local')===connection)this.clients.delete('local')
      this.preparing=false
    }
    try {
      client=await connection
      if(!client || client.disconnected)throw appError('serviceDisconnected')
      const owner=client
      const {reservation,pid}=await this.updateRequest(owner,'updates.reserve')
      if(typeof reservation!=='string' || !reservation || typeof pid!=='number' || !Number.isSafeInteger(pid) || pid<=1){
        owner.close()
        throw appError('invalidResponse')
      }
      let state:'held'|'committing'|'committed'|'closed'='held'
      return {
        pid,
        commit:async()=>{
          if(state!=='held')throw appError('invalidAccess')
          state='committing'
          try {
            const reply=await this.updateRequest(owner,'updates.commit',{reservation})
            if(reply.stopping!==true || reply.pid!==pid)throw appError('invalidResponse')
            state='committed'
          } catch(error){state='held';throw error}
        },
        cancel:async()=>{
          if(state==='committed'){
            // The helper did not receive authorization. The old socket is stopping.
            state='closed'
            owner.close()
            resume()
            return
          }
          if(state!=='held')return
          state='closed'
          try {
            const result=await this.updateRequest(owner,'updates.cancel',{reservation})
            if(result.cancelled!==true)owner.close()
          } catch {owner.close()}
          finally {resume()}
        }
      }
    } catch(error){resume();throw error}
  }

  subscribe(environmentId: string, after: number, send: (update: StreamUpdate) => void) {
    if (!this.environments.some(env => env.id === environmentId) || !Number.isSafeInteger(after) || after < 0)
      throw appError('invalidSubscription')
    let cursor = after
    let history = after === 0
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let connected: boolean | undefined
    let lastFailure: Message["code"] | undefined
    const poll = async () => {
      let wait = 350
      if(this.preparing){
        if(active)timer=setTimeout(poll,wait)
        return
      }
      try {
        const { events: raw } = await this.request(command('events.read', { environmentId }, { after: cursor }))
        if (!Array.isArray(raw)) throw appError('invalidEventPage')
        const events = raw.map(parseEvent)
        let nextCursor = cursor
        for (const event of events) {
          if (event.target.environmentId !== environmentId || event.sequence <= nextCursor) throw appError('invalidEventSequenceOrEnvironment')
          nextCursor = event.sequence
        }
        if (active && (events.length || !connected)) send({ environmentId, connected: true, events, history })
        cursor = nextCursor
        connected = true
        if (events.length === 256) wait = 0
        else history = false
      } catch (error) {
        const fields = errorFields(error)
        if (active && !this.preparing && (connected !== false || lastFailure !== fields.issue?.code)) {
          send({ environmentId, connected: false, events: [], ...fields })
          connected = false
          lastFailure = fields.issue?.code
        }
        wait = 1200
      }
      if (active) timer = setTimeout(poll, wait)
    }
    void poll()
    return () => { active = false; clearTimeout(timer) }
  }

  dispose() {
    for (const client of this.clients.values()) void client.then(value => value.close(), () => {})
    this.clients.clear()
  }
}
