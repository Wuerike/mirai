import { test as base, expect } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { command, type Command, type Data, type DesktopApi, type StreamUpdate } from '@mirai/contracts'
import { connectService, LineClient } from '../../apps/service/src/client'
import { Store } from '../../apps/service/src/storage/database'
import { spawn } from 'node:child_process'
import { openWslBridge } from '../../apps/desktop/src/wslBridge'
import { Gateway } from '../../apps/desktop/src/gateway'

export interface DesktopFixture {
  environmentId: string
  browserCommands: Command[]
  bridgeArgs: string[][]
  dataDir: string
  store: Store
  request: (req: Command) => Promise<Data>
  restart: () => Promise<void>
  disconnect: () => void
}
type BrowserBindings = {
  mirai: DesktopApi
  miraiInvoke: DesktopApi['command']
  miraiListen: (id: string, env: string, after: number) => Promise<void>
  miraiStop: (id: string) => Promise<void>
  miraiUpdate: (id: string, update: StreamUpdate) => void
}

export const test = base.extend<{ desktop: DesktopFixture; wslDistribution:string; defaultWorkspaceRoot:boolean; secondEnvironment:boolean; referenceScreens:boolean }>({
  referenceScreens:[false,{option:true}],
  secondEnvironment: [false,{option:true}],
  wslDistribution: ['', {option:true}],
  defaultWorkspaceRoot: [false, {option:true}],
  desktop: async ({ page, wslDistribution, defaultWorkspaceRoot, secondEnvironment, referenceScreens }, use) => {
    const base = wslDistribution && process.env.WSL_DISTRO_NAME ? '/mnt/c/Windows/Temp' : tmpdir()
    const dataDir = mkdtempSync(join(base, 'mirai-ui-'))
    const environmentId = wslDistribution ? 'wsl:'+wslDistribution : 'test:local'
    const program = resolve(defaultWorkspaceRoot ? 'tests/fixtures/service-home.cjs' : 'dist/service/main.cjs')
    const bridgeArgs:string[][] = []
    const store = new Store(join(dataDir, 'mirai.sqlite'), environmentId)
    let available = true
    const gateway = new Gateway([{ id: environmentId, label: referenceScreens?'Windows':'Ambiente de teste', connect: async () => {
      if (!available) throw Error('Transporte indisponível')
      if (wslDistribution) {
        const bridge = openWslBridge(wslDistribution, {program,runtime:process.execPath,dataDir},
          (exe,args) => {
            bridgeArgs.push(args)
            return process.platform === 'win32' ? spawn(exe,args) : spawn(args[3],args.slice(4))
          })
        return bridge.client
      }
      const socket = await connectService({ environmentId, dataDir, program })
      return new LineClient(socket, socket)
    } },...(secondEnvironment ? [{id:'test:other',label:'Segundo ambiente',connect:async()=>{
      const socket=await connectService({environmentId:'test:other',dataDir:join(dataDir,'other'),program})
      return new LineClient(socket,socket)
    }}] : [])])
    const subscriptions = new Map<string, () => void>()
    const previousEditor = process.env.MIRAI_VSCODE_PATH
    const editor = join(dataDir,'code')
    writeFileSync(editor, [
      '#!/usr/bin/env node', "const fs = require('node:fs')", "const path = require('node:path')",
      "fs.appendFileSync(path.join(__dirname,'editor.jsonl'),JSON.stringify({cwd:process.cwd(),args:process.argv.slice(2)})+'\\n')",
    ].join('\n'),{mode:0o700})
    process.env.MIRAI_VSCODE_PATH = editor
    const previousRoot = process.env.MIRAI_WORKSPACE_ROOT
    process.env.MIRAI_WORKSPACE_ROOT = join(dataDir,'workspaces')
    const previousClaude=process.env.MIRAI_CLAUDE_PATH
    process.env.MIRAI_CLAUDE_PATH=resolve('tests/fixtures/claude-cli.mjs')
    const previousCodex = process.env.MIRAI_CODEX_PATH
    process.env.MIRAI_CODEX_PATH = resolve('tests/fixtures/codex.mjs')
    const previousThreads=process.env.MIRAI_FIXTURE_THREADS
    if(referenceScreens)process.env.MIRAI_FIXTURE_THREADS=dataDir
    const otherPid=secondEnvironment && (await gateway.request(command('system.info',{environmentId:'test:other'}))).pid
    let { pid } = await gateway.request(command('system.info', { environmentId }))
    try {
      const browserCommands:Command[]=[]
      await page.exposeFunction('miraiInvoke', (req:Command)=>{
        browserCommands.push(req)
        return gateway.request(req)
      })
      await page.exposeFunction('miraiListen', (id: string, env: string, after: number) => {
        subscriptions.set(id, gateway.subscribe(env, after, update => {
          void page.evaluate(([key, value]) => (window as unknown as BrowserBindings).miraiUpdate(key, value),
            [id, update] as const).catch(() => { subscriptions.get(id)?.(); subscriptions.delete(id) })
        }))
      })
      await page.exposeFunction('miraiStop', (id: string) => { subscriptions.get(id)?.(); subscriptions.delete(id) })
      await page.addInitScript(() => {
        const w = window as unknown as BrowserBindings
        const listeners = new Map<string, (update: StreamUpdate) => void>()
        w.miraiUpdate = (id, update) => listeners.get(id)?.(update)
        w.mirai = {
          command: req => w.miraiInvoke(req),
          subscribe(env, after, receive) {
            const id = crypto.randomUUID()
            listeners.set(id, receive)
            void w.miraiListen(id, env, after)
            return () => { listeners.delete(id); void w.miraiStop(id) }
          },
        }
      })
      await use({ environmentId, dataDir, bridgeArgs, browserCommands, store, request: req => gateway.request(req), restart: async()=>{
        const previous=pid
        gateway.dispose();process.kill(Number(previous))
        await expect.poll(async()=>{
          try {pid=(await gateway.request(command('system.info',{environmentId}))).pid;return pid!==previous}
          catch{return false}
        }).toBe(true)
      }, disconnect: () => { available = false; gateway.dispose() } })
    } finally {
      available = false
      if(previousThreads===undefined)delete process.env.MIRAI_FIXTURE_THREADS
      else process.env.MIRAI_FIXTURE_THREADS=previousThreads
      if (previousEditor === undefined) delete process.env.MIRAI_VSCODE_PATH
      else process.env.MIRAI_VSCODE_PATH = previousEditor
      if (previousRoot === undefined) delete process.env.MIRAI_WORKSPACE_ROOT
      else process.env.MIRAI_WORKSPACE_ROOT = previousRoot
      if(previousClaude===undefined) delete process.env.MIRAI_CLAUDE_PATH
      else process.env.MIRAI_CLAUDE_PATH=previousClaude
      if (previousCodex === undefined) delete process.env.MIRAI_CODEX_PATH
      else process.env.MIRAI_CODEX_PATH = previousCodex
      for (const stop of subscriptions.values()) stop()
      gateway.dispose()
      store.close()
      if(otherPid)process.kill(Number(otherPid))
      process.kill(Number(pid))
      rmSync(dataDir, { recursive: true, force: true })
    }
  },
})
export { expect }
