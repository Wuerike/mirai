import { appError, errorFields } from "@mirai/contracts"
import type {UsageSources} from './providers/subscriptions'
import type {ProviderRegistry} from './providers/provider'
import {providerSetupFor,type ProviderSetupOptions} from './providers/setup'
import { randomUUID } from 'node:crypto'
import { createServer, type Socket } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdir, rename, writeFile, chmod } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { command, failure, parseCommand, PROTOCOL_VERSION, success, type Command } from '@mirai/contracts'
import { discover } from './client'
import { chatsFor, dispatch, subscriptionsFor } from './commands'
import { Store } from './storage/database'

import { CleanupScheduler } from './lifecycle/scheduler'
import { initCleanup,recoverCleanup } from './lifecycle/remove'
import { closeWatchers } from './files/watch'
import { releaseFiles } from './files/use'
import { recoverMemory } from './lifecycle/memory'
import { recoverPreparations } from './worktrees/prepare'
import { endTerminals, releaseTerminalReaders } from './environment/terminal'
import { prepareWorkspaceRoot, workspaceRoot } from './workspaces/folder'
import { recoverWorkspaces } from './workspaces/create'
import { updateBlockers } from './updates'

function updateGate(store:Store,sockets:Set<Socket>,scheduler:CleanupScheduler,busy:()=>boolean) {
  let held:{socket:Socket;id:string;expires:number;timer:NodeJS.Timeout}|undefined
  let committed=false
  const release=(owner:Socket)=>{
    if(!held || held.socket!==owner || committed)return
    clearTimeout(held.timer)
    held=undefined
    scheduler.suspend(false)
    chatsFor(store).cancelUpdate()
  }
  function status(){
    return {...updateBlockers(store),otherClient:sockets.size>1}
  }
  function ensureIdle(){
    const {turns,terminals,otherClient}=status()
    if(turns || terminals || otherClient || busy() || chatsFor(store).updateConflict)throw appError('operationInProgress')
  }
  async function request(socket:Socket,req:Command,desktop:boolean) {
    store.checkTarget(req)
    if(committed)throw appError('serviceDisconnected')
    if(req.action==='updates.status')return status()
    if(req.action==='updates.reserve' && !held){
      ensureIdle()
      const id=randomUUID()
      chatsFor(store).reserveUpdate()
      held={socket,id,expires:Date.now()+60_000,timer:setTimeout(()=>release(socket),60_000)}
      held.timer.unref()
      scheduler.suspend(true)
      return {reservation:id,pid:process.pid}
    }
    if(req.action==='updates.cancel' || req.action==='updates.commit'){
      if(!held || held.socket!==socket || held.id!==req.payload.reservation)throw appError('invalidAccess')
      if(req.action==='updates.cancel'){
        release(socket)
        return {cancelled:true}
      }
      try {
        if(Date.now()>=held.expires)throw appError('invalidAccess')
        ensureIdle()
        committed=true
        clearTimeout(held.timer)
        return {stopping:true,pid:process.pid}
      } catch(error) {release(socket);throw error}
    }
    if(held)throw appError('operationInProgress')
    return dispatch(store,req,socket,desktop)
  }
  return {request,release}
}

function serveClient(socket: Socket, store: Store, token: string,desktopToken:string, scheduler:CleanupScheduler, requests:Set<Promise<void>>,
  gate:ReturnType<typeof updateGate>,close:()=>Promise<void>) {
  let detach:(()=>void)|undefined
  socket.once('close',()=>{gate.release(socket);releaseFiles(store,socket);releaseTerminalReaders(store,socket);providerSetupFor(store).release(socket);detach?.()})
  let authenticated = false
  let desktop=false
  socket.on('error', () => socket.destroy())
  const lines = createInterface({ input: socket })
  lines.on('error',()=>socket.destroy())
  lines.on('line', line => {
    try {
      const message = JSON.parse(line)
      if (!authenticated) {
        if (message?.token !== token || message.version !== PROTOCOL_VERSION) throw appError('invalidAccess')
        authenticated = true
        desktop=message.desktopToken===desktopToken
        return
      }
      const request = parseCommand(message)
      detach ??= scheduler.attach()
      const job=gate.request(socket,request,desktop).then(data => success(request, data), error => {
        const {error:message,issue} = errorFields(error)
        return failure(request,message,issue)
      })
        .then(reply => {
          const stop=reply.ok && request.action==='updates.commit'
          if(!socket.destroyed)socket.write(JSON.stringify(reply)+'\n',()=>{if(stop)void close()})
          else if(stop)void close()
        })
        .catch(()=>{socket.destroy()})
      requests.add(job)
      void job.then(()=>requests.delete(job))
    } catch { socket.destroy() }
  })
}

export async function recoverService(store:Store) {
  const request=command('workspace.verifyAccess',{environmentId:store.environmentId})
  const path=workspaceRoot()
  try {
    prepareWorkspaceRoot(path)
    store.append(request,'workspace.access',{path,writable:true})
  } catch(error) {
    store.append(request,'workspace.access',{path,writable:false,error:String(error)})
  }
  const chats=chatsFor(store)
  recoverWorkspaces(chats)
  initCleanup(store)
  recoverCleanup(store)
  recoverMemory(store)
  recoverPreparations(store)
}

export async function serve(environmentId: string, dataDir: string,providers?:ProviderRegistry,usageSources?:UsageSources,
  setupOptions?:ProviderSetupOptions) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  // The SQLite write lock serializes discovery and publication and is released by the OS on crash.
  const registry = new DatabaseSync(join(dataDir, 'registry.sqlite'))
  registry.exec('PRAGMA busy_timeout=10000; BEGIN IMMEDIATE')
  try {
    const existing = await discover(dataDir)
    if (existing) { existing.destroy(); return }
    const store = new Store(join(dataDir, 'mirai.sqlite'), environmentId)
    if(usageSources)subscriptionsFor(store,usageSources)
    if(providers)chatsFor(store,providers)
    const setup=providerSetupFor(store,setupOptions)
    const recovery=recoverService(store)
    const token = randomUUID()
    const desktopToken=randomUUID()
    const socketName = 'mirai-' + randomUUID()
    const path = process.platform === 'win32' ? '\\\\.\\pipe\\' + socketName : join(tmpdir(), socketName + '.sock')
    const scheduler=new CleanupScheduler(store)
    const sockets=new Set<Socket>()
    const requests=new Set<Promise<void>>()
    let recovering=true
    void recovery.then(()=>{recovering=false},()=>{})
    const gate=updateGate(store,sockets,scheduler,()=>recovering || requests.size>0 || setup.busy)
    const server=createServer(socket=>{
      sockets.add(socket)
      socket.once('close',()=>sockets.delete(socket))
      serveClient(socket,store,token,desktopToken,scheduler,requests,gate,close)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(path, resolve)
    })
    if (process.platform !== 'win32') await chmod(path, 0o600)
    store.append(command('service.start', { environmentId }), 'service.started', { pid: process.pid })
    const temp = join(dataDir, 'endpoint.' + token + '.json')
    await writeFile(temp, JSON.stringify({ path, token, desktopToken, version: PROTOCOL_VERSION }), { mode: 0o600 })
    await rename(temp, join(dataDir, 'endpoint.json'))
    let stopping:Promise<void>|undefined
    async function shutdown(){
      const closed=new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))
      for(const socket of sockets)socket.destroy()
      // Socket close releases terminal long polls and file leases before the database closes.
      await closed
      const chatsClosed=chatsFor(store).close()
      try{
        await chatsClosed
        await setup.close()
        await recovery
        await Promise.all(requests)
      }finally{
        closeWatchers(store)
        // Drain native PTY exit callbacks before the service process exits.
        try{await endTerminals(store)}finally{
          store.close()
          process.off('SIGINT',onSignal)
          process.off('SIGTERM',onSignal)
        }
      }
    }
    function close(){stopping??=shutdown();return stopping}
    function onSignal(){
      const timeout=setTimeout(()=>process.exit(1),10000)
      timeout.unref()
      void close().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)})
    }
    process.once('SIGINT',onSignal)
    process.once('SIGTERM',onSignal)
    return close
  } finally { registry.close() }
}
