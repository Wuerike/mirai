import { command, type Data, parseCommand, parseEvent, type StreamUpdate } from '@mirai/contracts'
import type { LineClient } from '../../service/src/client'

export interface Environment { id: string; label: string; connect: () => Promise<LineClient> }

export function windowOptions(preload: string) {
  return { width: 1280, height: 840, minWidth: 700, minHeight: 480,
    webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false } }
}
export function assertSender(frame: { url: string } | null, mainFrame: { url: string }, url: string) {
  if (!frame || frame !== mainFrame || frame.url.split('#')[0] !== url) throw Error('Origem IPC inválida')
  return true
}

export class Gateway {
  private clients = new Map<string, Promise<LineClient>>()

  constructor(private environments: Environment[]) {}
  async request(input: unknown): Promise<Data> {
    const req = parseCommand(input)
    if (req.action === 'desktop.environments' && req.target.environmentId === 'desktop') {
      return { environments: this.environments.map(({ id, label }) => ({ id, label })) }
    }
    const env = this.environments.find(item => item.id === req.target.environmentId)
    if (!env) throw Error('Ambiente indisponível')
    let connecting = this.clients.get(env.id)
    if (!connecting) {
      connecting = env.connect()
      this.clients.set(env.id, connecting)
    }
    let client: LineClient | undefined
    try {
      client = await connecting
      return await client.request(req)
    } catch (error) {
      if ((!client || client.disconnected) && this.clients.get(env.id) === connecting) this.clients.delete(env.id)
      throw error
    }
  }

  subscribe(environmentId: string, after: number, send: (update: StreamUpdate) => void) {
    if (!this.environments.some(env => env.id === environmentId) || !Number.isSafeInteger(after) || after < 0)
      throw Error('Assinatura inválida')
    let cursor = after
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let connected: boolean | undefined
    const poll = async () => {
      let wait = 350
      try {
        const { events: raw } = await this.request(command('events.read', { environmentId }, { after: cursor }))
        if (!Array.isArray(raw)) throw Error('Página de eventos inválida')
        const events = raw.map(parseEvent)
        for (const event of events) {
          if (event.target.environmentId !== environmentId || event.sequence <= cursor) throw Error('Sequência ou ambiente de evento inválido')
          cursor = event.sequence
        }
        if (active && (events.length || !connected)) send({ environmentId, connected: true, events })
        connected = true
        if (events.length === 256) wait = 0
      } catch (error) {
        if (active && connected !== false) send({ environmentId, connected: false, events: [], error: String(error) })
        connected = false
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
