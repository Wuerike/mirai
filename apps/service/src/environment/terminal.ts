import { randomUUID } from 'node:crypto'
import { spawn, type IPty } from '@lydell/node-pty'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { nativeTools } from './native'
import { readyCheckout } from '../files/files'

interface Session {id:string; pty:IPty; end:number; history:string; exitCode?:number}
const sessions = new WeakMap<Store,Map<string,Session>>()
const maxHistory = 512 * 1024

function dimension(value:unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value<1 || value>4096) throw Error('Dimensão inválida')
  return value
}

export function terminal(store:Store, {action,target,payload}:Command) {
  const {path} = readyCheckout(store,target)
  const checkout = target.worktreeId!
  let pool = sessions.get(store)
  if (!pool) {pool=new Map();sessions.set(store,pool)}
  let session = pool.get(checkout)
  if (action === 'terminal.open') {
    if (!session || session.exitCode !== undefined) {
      const tools=nativeTools()
      const pty = spawn(tools.shell,[],{cwd:tools.cwd(path),name:'xterm-256color',cols:80,rows:24,env:process.env})
      const created:Session = {id:randomUUID(),pty,end:0,history:''}
      pty.onData(data => {
        created.history = (created.history + data).slice(-maxHistory)
        created.end += data.length
      })
      pty.onExit(({exitCode}) => {created.exitCode=exitCode})
      pool.set(checkout,created)
      session=created
    }
    return {id:session.id,pid:session.pty.pid,path}
  }
  if (!session || payload.id !== session.id) throw Error('Terminal indisponível neste checkout')
  if (action === 'terminal.read') {
    const after = payload.after ?? 0
    if (typeof after!=='number' || !Number.isSafeInteger(after) || after<0 || after>session.end) throw Error('Cursor inválido')
    const start = session.end - session.history.length
    return {output:session.history.slice(Math.max(0,after-start)),end:session.end,exitCode:session.exitCode}
  }
  if (action === 'terminal.close') {
    if (session.exitCode === undefined) session.pty.kill()
    if (session.exitCode !== undefined) pool.delete(checkout)
  } else {
    if (session.exitCode !== undefined) throw Error('Terminal encerrado')
    if (action === 'terminal.resize') session.pty.resize(dimension(payload.cols),dimension(payload.rows))
    if (action === 'terminal.write') {
      if (typeof payload.input !== 'string') throw Error('Entrada de terminal inválida')
      session.pty.write(payload.input)
    }
  }
  return {}
}

export function terminalInUse(store:Store,id:string) {
  const session=sessions.get(store)?.get(id)
  return !!session && session.exitCode===undefined
}

export function closeTerminals(store:Store) {
  for (const session of sessions.get(store)?.values() ?? []) {
    if (session.exitCode === undefined) session.pty.kill()
  }
  sessions.delete(store)
}
