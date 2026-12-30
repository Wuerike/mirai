import { randomUUID } from 'node:crypto'
import type { ChildProcess } from 'node:child_process'
import { appError, isRecord, type Data } from '@mirai/contracts'
import { filterAcpOutput } from './acpxInput'
import { RpcRequestError } from './rpc'

export const codexComposerMethod = '_mirai/codexComposer'
export const codexComposerIdPrefix = 'mirai-composer-'
export const codexComposerMethods = new Set([
  'skills/list', 'model/list', 'thread/read', 'account/read', 'mcpServerStatus/list', 'config/read',
  'config/value/write', 'config/mcpServer/reload', 'mcpServer/oauth/login',
  'mcpServer/resource/read', 'mcpServer/tool/call',
])
export const codexComposerNotifications = new Set([
  'skills/changed', 'mcpServer/startupStatus/updated', 'mcpServer/oauthLogin/completed', 'thread/tokenUsage/updated',
])

/** A separate request lane on the agent's stdio. ACP never receives these replies. */
export class CodexComposerRpc {
  private child?: ChildProcess
  private pending = new Map<string, (frame?: Data) => void>()

  constructor(private notify: (method: string, params: Data) => void) {}

  attach(child: ChildProcess) {
    this.child = child
    child.once('close', () => {
      if (this.child !== child) return
      this.child = undefined
      for (const finish of this.pending.values()) finish()
      this.pending.clear()
    })
    filterAcpOutput(child, frame => {
      if (frame.method === codexComposerMethod && isRecord(frame.params)) {
        if (this.child === child && typeof frame.params.method === 'string' && isRecord(frame.params.params))
          this.notify(frame.params.method, frame.params.params)
        return true
      }
      if (typeof frame.id !== 'string' || !frame.id.startsWith(codexComposerIdPrefix)) return false
      this.pending.get(frame.id)?.(frame)
      return true
    })
  }

  request(method: string, params: Data = {}) {
    const input = this.child?.stdin
    if (!input?.writable) return Promise.reject(appError('connectionClosed'))
    const id = codexComposerIdPrefix + randomUUID()
    return new Promise<Data>((resolve, reject) => {
      const finish = (frame?: Data) => {
        clearTimeout(timeout)
        this.pending.delete(id)
        if (!frame) reject(appError('codexComposerUnavailable'))
        else if (isRecord(frame.error)) reject(new RpcRequestError(String(frame.error.message ?? 'Codex'),
          typeof frame.error.code === 'number' ? frame.error.code : undefined))
        else if (!isRecord(frame.result) && (method === 'config/value/write' || method === 'config/mcpServer/reload'))
          reject(appError('codexComposerUnavailable'))
        else resolve(isRecord(frame.result) ? frame.result : {})
      }
      const timeout = setTimeout(finish, 12_000)
      this.pending.set(id, finish)
      input.write(JSON.stringify({ jsonrpc: '2.0', id, method: codexComposerMethod, params: { method, params } }) + '\n',
        error => { if (error) finish() })
    })
  }
}
