import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { isRecord, type Data } from '@mirai/contracts'

export interface ProviderEvent {
  kind: 'started' | 'message' | 'completed' | 'question' | 'tool' | 'disconnected' | 'compacted'
  threadId: string
  turnId?: string
  text?: string
  status?: string
  requestId?: string | number
  tool?: string
  callId?: string
  args?: Data
  questions?: Data[]
}

export class Codex {
  private child: ChildProcessWithoutNullStreams
  private pending = new Map<number, { resolve: (data: Data) => void; reject: (error: Error) => void }>()
  private next = 0
  private failure?: Error
  private thread = ''
  constructor(private cwd: string, private emit: (event: ProviderEvent) => void,
    executable = process.env.MIRAI_CODEX_PATH ?? 'codex') {
    this.child = spawn(executable, ['app-server', '--listen', 'stdio://'], { cwd, stdio: 'pipe', windowsHide: true })
    this.child.stderr.resume()
    const lines = createInterface({ input: this.child.stdout })
    lines.on('line', line => {
      try { this.receive(JSON.parse(line)) } catch (error) { this.stop(Error('Protocolo Codex inválido: ' + String(error))) }
    })
    this.child.once('error', error => this.stop(Error('Falha ao iniciar Codex: ' + error.message)))
    this.child.stdin.on('error', error => this.stop(Error('Transporte Codex: ' + error.message)))
    lines.once('close', () => this.stop(Error('Processo Codex desconectado')))
  }

  private stop(error: Error) {
    if (this.failure) return
    this.failure = error
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
    this.child.kill()
    this.emit({ kind: 'disconnected', threadId: this.thread, text: error.message })
  }

  private write(value: Data) {
    if (this.failure) throw this.failure
    this.child.stdin.write(JSON.stringify(value) + '\n')
  }

  private rpc(method: string, params: Data): Promise<Data> {
    if (this.failure) return Promise.reject(this.failure)
    const id = ++this.next
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.write({ id, method, params })
    })
  }

  private receive(message: Data) {
    if (typeof message.method !== 'string') {
      const pending = this.pending.get(Number(message.id))
      if (!pending) return
      this.pending.delete(Number(message.id))
      if (isRecord(message.result)) pending.resolve(message.result)
      else pending.reject(Error(String(isRecord(message.error) ? message.error.message : 'Resposta Codex inválida')))
      return
    }
    const p = message.params
    if (!isRecord(p)) return
    const threadId = String(p.threadId ?? '')
    const turnId = typeof p.turnId === 'string' ? p.turnId : undefined
    const dest = { threadId, turnId }
    if (typeof message.id === 'number' || typeof message.id === 'string') {
      const requestId = message.id
      if (message.method === 'item/tool/call' && isRecord(p.arguments)) {
        this.emit({ ...dest, kind: 'tool', requestId, tool: String(p.tool), callId: String(p.callId), args: p.arguments })
      } else if (message.method === 'item/tool/requestUserInput' && Array.isArray(p.questions)) {
        this.emit({ ...dest, kind: 'question', requestId, questions: p.questions.filter(isRecord) })
      } else this.write({ id: requestId, error: { code: -32601, message: 'Pedido indisponível neste cliente' } })
    } else if (message.method === 'item/completed' && isRecord(p.item) && p.item.type === 'agentMessage') {
      this.emit({ ...dest, kind: 'message', text: String(p.item.text) })
    } else if (['turn/started', 'turn/completed'].includes(message.method) && isRecord(p.turn)) {
      this.emit({ threadId, turnId: String(p.turn.id), kind: message.method === 'turn/started' ? 'started' : 'completed',
        status: String(p.turn.status), text: isRecord(p.turn.error) ? String(p.turn.error.message) : undefined })
    } else if (message.method === 'thread/compacted' ||
      (message.method === 'item/completed' && isRecord(p.item) && p.item.type === 'contextCompaction')) this.emit({ ...dest, kind: 'compacted' })
  }

  async open(threadId?: string, dynamicTools: Data[] = [], developerInstructions?: string, replaceMissingEmpty = false) {
    const info = await this.rpc('initialize', { clientInfo: { name: 'mirai', title: 'Mirai', version: '0.1.0' }, capabilities: { experimentalApi: true } })
    if (typeof info.userAgent !== 'string') throw Error('Inicialização Codex incompatível')
    this.write({ method: 'initialized' })
    const params = { cwd: this.cwd, approvalPolicy: 'never', sandbox: 'read-only', developerInstructions }
    let expected = threadId
    const start = () => this.rpc('thread/start', { ...params, dynamicTools, ephemeral: false, historyMode: 'legacy' })
    let response: Data
    try { response = threadId ? await this.rpc('thread/resume', { ...params, threadId }) : await start() }
    catch (error) {
      if (!threadId || !replaceMissingEmpty || !(error instanceof Error) || !error.message.startsWith('no rollout found for thread id ')) throw error
      expected = undefined
      response = await start()
    }
    if (!isRecord(response.thread) || typeof response.thread.id !== 'string' || (expected && expected !== response.thread.id))
      throw Error('Conversa Codex incompatível')
    this.thread = response.thread.id
    return this.thread
  }

  async send(threadId: string, text: string, operationId: string) {
    const response = await this.rpc('turn/start', { threadId, cwd: this.cwd, clientUserMessageId: operationId, input: [{ type: 'text', text, text_elements: [] }] })
    if (!isRecord(response.turn) || typeof response.turn.id !== 'string') throw Error('Turno Codex inválido')
    return response.turn.id
  }

  async history(threadId: string): Promise<Data[]> {
    const { thread } = await this.rpc('thread/read', { threadId, includeTurns: true })
    if (!isRecord(thread) || thread.id !== threadId || !Array.isArray(thread.turns)) throw Error('Histórico Codex indisponível')
    return thread.turns.filter(isRecord)
  }

  compact(threadId: string) { return this.rpc('thread/compact/start', { threadId }) }
  answer(id: number | string, answers: Data) { this.write({ id, result: { answers } }) }
  toolResult(id: number | string, text: string, success: boolean) {
    this.write({ id, result: { success, contentItems: [{ type: 'inputText', text }] } })
  }
  close() { this.stop(Error('Processo Codex encerrado')) }
}
