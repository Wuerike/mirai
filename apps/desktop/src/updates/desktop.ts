import { type ChildProcess, fork, type StdioOptions } from 'node:child_process'
import { createPublicKey } from 'node:crypto'
import { type EventEmitter, once } from 'node:events'
import { closeSync, mkdirSync, openSync, readdirSync } from 'node:fs'
import { copyFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { command, type Locale } from '@mirai/contracts'
import { buildOf } from '../../../service/src/build.ts'
import type { Gateway } from '../gateway.ts'
import { updateAttempts } from './attempt.ts'
import { updateCache } from './cache.ts'
import type { UpdateSource } from './check.ts'
import { updateController } from './controller.ts'
import { profileLock, type Session } from './helper.ts'
import { prepareInstall } from './prepare.ts'

type HelperPaths = { desktop:string; runtime:string; locale:Locale }
type Channel = EventEmitter & { connected:boolean; send?:(message:object,done:(error:Error|null)=>void) => boolean }
type Desktop = {
  profile:string
  program:string
  executable:string
  id?:string
  source:UpdateSource|(() => UpdateSource)
  channel?:Channel
  gateway:Pick<Gateway,'request'|'updateStatus'|'reserveUpdate'>
  launch:(session:Session) => Promise<{ authorize:() => Promise<void>; cancel:() => Promise<void> }>
  origin:string
  windows:Parameters<typeof prepareInstall>[0]['windows']
  quit:() => void
  openNotes:(url:string) => Promise<void>
}

export class ProfileInUse extends Error {
  name = 'ProfileInUse'
}

function acquire(profile:string, role:'desktop'|'helper') {
  try { return profileLock(profile,role) }
  catch (cause) { throw new ProfileInUse(role,{ cause }) }
}

function send(channel:Channel,message:object) {
  return new Promise<void>((resolve,reject) => {
    if (!channel.send || !channel.connected) return reject(Error('Missing update channel'))
    channel.send(message,(error:Error|null) => error ? reject(error) : resolve())
  })
}

async function exchange(channel:Channel,message:object) {
  const done = new AbortController()
  const options = { signal:AbortSignal.any([done.signal,AbortSignal.timeout(15_000)]) }
  try {
    const reply = Promise.race([
      once(channel,'message',options),
      once(channel,'disconnect',options).then(() => { throw Error('Lost update channel') }),
    ])
    const [[value]] = await Promise.all([reply,send(channel,message)])
    return value
  } finally { done.abort() }
}

function spawnHelper(cwd:string, execPath:string) {
  // Avoid inheriting Chromium's open files while the installation is being replaced.
  const fd = process.versions.electron && process.platform !== 'win32' ? openSync('/dev/null','r+') : undefined
  try {
    const stdio:StdioOptions = ['ignore','ignore','ignore','ipc']
    if (fd !== undefined) {
      const last = Math.max(...readdirSync('/dev/fd').map(Number))
      while (stdio.length <= last) stdio.push(fd)
    }
    return fork(join(cwd,'helper.cjs'),[],{ cwd,execPath,execArgv:[],detached:true,windowsHide:true,stdio })
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

const temporary = /^mirai-helper-[a-f0-9-]{36}$/
function cleanup(path:string) {
  return rm(path,{ recursive:true,force:true,maxRetries:10,retryDelay:150 }).catch(() => {
    // Windows may still hold node.exe. Retry on the next opening.
  })
}

export async function launchHelper(session:Session,{ desktop,runtime,locale }:HelperPaths) {
  const cwd = join(session.profile,`mirai-helper-${session.id}`)
  await mkdir(cwd,{ mode:0o700 })
  let child:ChildProcess|undefined
  async function cancel() {
    if (child && child.exitCode === null && !child.signalCode) {
      const closed = once(child,'exit',{signal:AbortSignal.timeout(5_000)}).catch(() => {})
      if (child.connected) child.disconnect()
      await closed
      child.unref()
    }
    await cleanup(cwd)
  }
  try {
    const execPath = join(cwd,process.platform === 'win32' ? 'node.exe' : 'node')
    await copyFile(runtime,execPath)
    for (const name of ['helper.cjs','update.json']) await copyFile(join(desktop,name),join(cwd,name))
    const supervisor = spawnHelper(cwd,execPath)
    child = supervisor
    const reply = await exchange(supervisor,{ session,locale })
    if (reply?.type !== 'ready' || reply.id !== session.id) throw Error('Invalid helper')
    return {
      cancel,
      async authorize() {
        await send(supervisor,{ type:'authorize', id:session.id })
        supervisor.unref()
      },
    }
  } catch (error) {
    await cancel()
    throw error
  }
}

async function startDesktop(options:Desktop, release:() => void) {
  const { profile, channel=process, id, gateway } = options
  let previousKey:UpdateSource['publicKey']|undefined
  if (id) {
    if (!channel.connected) throw Error('Missing supervisor')
    const reply = await exchange(channel,{ type:'desktop', id, profile })
    if (reply?.type !== 'confirm' || reply.id !== id) throw Error('Invalid handoff')
    previousKey = createPublicKey(reply.publicKey)
  }
  acquire(profile,'helper')()
  const source = typeof options.source === 'function' ? options.source() : options.source
  const cache = updateCache(source.manualInstall && source.installed.platform==='linux' ? join(profile,'appimage') : profile)
  const attempts = updateAttempts(cache,source)
  // Only this attempt may use the previous version's key. New offers always use the installed key.
  const previous = previousKey ? updateAttempts(cache,{...source,publicKey:previousKey}) : attempts
  const pending = previous.pending()
  if (id && pending?.id !== id) throw Error('Wrong update profile')
  for (const name of readdirSync(profile)) {
    if (temporary.test(name) && name !== `mirai-helper-${id}`) void cleanup(join(profile,name))
  }

  async function reconcile(retry=false) {
    if (!pending || previous.pending()?.id !== pending.id) return
    if (pending.result !== 'success') return previous.reconcile({ id })
    let timer:NodeJS.Timeout|undefined
    try {
      const service = await Promise.race([
        gateway.request(command('system.info',{environmentId:'local'})).catch(() => null),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null),15_000) }),
      ])
      return previous.reconcile({ id:retry ? pending.id : id,service,expectedBuild:buildOf(options.program) })
    } finally { clearTimeout(timer) }
  }

  const controller = updateController({
    ...source, cache, packaged:true, openNotes:options.openNotes, status:() => gateway.updateStatus(),
    confirming:!!pending, reconfirm:() => reconcile(true),
    prepare:pkg => prepareInstall({
      origin:options.origin, windows:options.windows, reserve:() => gateway.reserveUpdate(), quit:options.quit,
      async launch(servicePid) {
        const { id } = attempts.begin(pkg)
        try {
          const helper = await options.launch({ profile,id,servicePid,desktopPid:process.pid,executable:options.executable,
            offerId:pkg.offer.offerId, version:pkg.offer.version })
          return {
            async authorize() {
              attempts.shutdown(id)
              await helper.authorize()
            },
            async cancel() {
              try { await helper.cancel() } finally {
                if (attempts.pending()?.result === 'started') attempts.fail(id,'interrupted')
              }
            },
          }
        } catch (error) {
          attempts.fail(id)
          throw error
        }
      },
    }),
  })
  return {
    controller,
    async opened() {
      if (pending) controller.setAttempt(await reconcile())
      if (id) {
        await send(channel,{ type:'opened',id })
        void cleanup(join(profile,`mirai-helper-${id}`))
      }
    },
    dispose() {
      controller.dispose()
      release()
    },
  }
}

export async function desktopUpdates(options:Desktop) {
  mkdirSync(options.profile,{ recursive:true,mode:0o700 })
  const release = acquire(options.profile,'desktop')
  try { return await startDesktop(options,release) }
  catch (error) { release(); throw error }
}
