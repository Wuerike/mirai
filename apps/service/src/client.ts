import { appError, ApplicationError } from "@mirai/contracts"
import { spawn, type ChildProcess } from 'node:child_process'
import { createConnection, type Socket } from 'node:net'
import { closeSync, openSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import type { Readable, Writable } from 'node:stream'
import { type Command, type Data, isRecord, parseReply, PROTOCOL_VERSION } from '@mirai/contracts'

export interface ConnectionOptions { environmentId: string; dataDir: string; program: string; runtime?: string; desktop?:boolean }
export interface Endpoint { path: string; token: string; version: number; desktopToken?:string }

export function connectEndpoint(endpoint: Endpoint,desktop=false): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(endpoint.path)
    socket.once('error', reject)
    socket.once('connect', () => {
      socket.write(JSON.stringify({ token: endpoint.token, version: PROTOCOL_VERSION,
        ...desktop&&{desktopToken:endpoint.desktopToken} }) + '\n')
      resolve(socket)
    })
  })
}

export async function discover(dataDir: string,desktop=false): Promise<Socket | undefined> {
  try {
    const endpoint = JSON.parse(await readFile(join(dataDir, 'endpoint.json'), 'utf8')) as Endpoint
    const socket = await connectEndpoint(endpoint,desktop)
    if (endpoint.version !== PROTOCOL_VERSION) { socket.destroy(); throw appError('incompatibleServiceVersion') }
    return socket
  } catch (error) {
    if (['ENOENT', 'ECONNREFUSED', 'EPIPE'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined
    throw error
  }
}

export async function connectService(options: ConnectionOptions): Promise<Socket> {
  const existing = await discover(options.dataDir,options.desktop)
  if (existing) return existing
  const fromElectron = process.versions.electron && process.platform !== 'win32'
  const nullFd = fromElectron ? openSync('/dev/null', 'r+') : undefined
  let child: ChildProcess
  try {
    const stdio = nullFd === undefined ? 'ignore' :
      Array<number>(Math.max(...readdirSync('/dev/fd').map(Number)) + 1).fill(nullFd)
    child = spawn(options.runtime ?? process.execPath, [options.program, '--serve', options.environmentId, options.dataDir],
      { detached: true, stdio, windowsHide: true })
  } finally { if (nullFd !== undefined) closeSync(nullFd) }
  let launchError: Error | undefined
  child.once('error', error => { launchError = error })
  child.unref()
  for (let attempt = 0; attempt < 200; attempt++) {
    await delay(50)
    const socket = await discover(options.dataDir,options.desktop)
    if (socket) return socket
    if (launchError) throw launchError
    if (child.exitCode) throw appError('serviceExitedDuringStartup', child.exitCode)
  }
  throw appError('timedOutLocatingTheService')
}

export class LineClient {
  private pending = new Map<string, { command: Command; resolve: (data: Data) => void; reject: (error: Error) => void }>()
  private closed = false

  constructor(private input: Readable, private output: Writable) {
    const lines = createInterface({ input })
    lines.on('line', line => {
      try {
        const value: unknown = JSON.parse(line)
        if (!isRecord(value) || typeof value.operationId !== 'string') throw appError('invalidResponse')
        const job = this.pending.get(value.operationId)
        if (!job) throw appError('unknownOperation')
        const reply = parseReply(value, job.command)
        this.pending.delete(value.operationId)
        if (reply.ok) job.resolve(reply.result)
        else job.reject(reply.issue ? new ApplicationError(reply.issue) : Error(reply.error))
      } catch (error) { this.close(error as Error) }
    })
    lines.on('error', error => this.close(error))
    lines.once('close', () => this.close())
    input.on('error', error => this.close(error))
    output.on('error', error => this.close(error))
  }

  get disconnected() { return this.closed }

  request(command: Command): Promise<Data> {
    if (this.closed) return Promise.reject(appError('serviceDisconnected'))
    if (this.pending.has(command.operationId)) return Promise.reject(appError('operationInProgress'))
    return new Promise((resolve, reject) => {
      this.pending.set(command.operationId, { command, resolve, reject })
      this.output.write(JSON.stringify(command) + '\n', error => { if (error) this.close(error) })
    })
  }

  close(error: Error = appError('serviceDisconnected')) {
    if (this.closed) return
    this.closed = true
    for (const job of this.pending.values()) job.reject(error)
    this.pending.clear()
    this.output.end()
    this.input.destroy()
  }
}
