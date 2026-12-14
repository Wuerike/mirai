import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { updateAttempts } from './attempt.ts'
import { updateCache } from './cache.ts'
import { systemClock, type UpdateSource } from './check.ts'
import type { VerifiedPackage } from './controller.ts'
import { restorePackage } from './download.ts'

export type Reopen = { id:string; profile:string; executable:string }
export type Session = Reopen & { desktopPid:number; servicePid:number; offerId:string; version:string }
export type InstallResult = 'success'|'failed'|'denied'|'restart-required'
type Supervisor = {
  session:Session
  source:UpdateSource
  authorize:() => Promise<string|undefined>
  install:(pkg:VerifiedPackage) => Promise<InstallResult>
  reopen:(request:Reopen, signal:AbortSignal, handoff:() => void) => Promise<void>
  recover?:() => Promise<void>
  alive?:(pid:number) => boolean
  now?:() => number
}

// The kernel releases both locks on a crash. They must overlap while handing off ownership.
export function profileLock(profile:string, role:'desktop'|'helper') {
  const lock = new DatabaseSync(join(profile,`update-${role}.sqlite`))
  try {
    lock.exec('BEGIN EXCLUSIVE')
    return () => { if (lock.isOpen) lock.close() }
  } catch (error) {
    lock.close()
    throw error
  }
}

function running(pid:number) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return true
  try { process.kill(pid,0); return true }
  catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH' }
}

export async function runHelper(options:Supervisor) {
  const { session, source, alive=running, now=Date.now } = options
  const { profile, id, executable, desktopPid, servicePid } = session
  const release = profileLock(profile,'helper')
  try {
    const grant = await options.authorize().catch(() => undefined)
    const cache = updateCache(profile)
    const attempts = updateAttempts(cache,source)
    const pending = attempts.pending()
    if (!pending || pending.id !== id || pending.result !== 'started') throw Error('Stale update')
    if (grant !== id || pending.step !== 'shutdown') {
      attempts.fail(id,'interrupted')
      return
    }
    const deadline = now()+60_000
    while (alive(desktopPid) || alive(servicePid)) {
      if (now() >= deadline) {
        attempts.fail(id,'timeout')
        if (!alive(desktopPid)) await options.recover?.()
        return
      }
      await delay(100)
    }

    // Read the files again after shutdown, including the signed metadata.
    const fresh = updateCache(profile)
    const current = updateAttempts(fresh,source)
    try {
      const attempt = current.claim(id)
      const pkg = await restorePackage(fresh,source)
      if (!pkg || attempt.offerId !== session.offerId || pkg.offer.offerId !== session.offerId ||
          attempt.to !== session.version || pkg.offer.version !== session.version) throw Error('Invalid package')
      current.installing(id)
      const result = await options.install(pkg).catch(() => 'failed' as const)
      current.reopen(id,result)
    } catch {
      current.fail(id)
    }
    const controller = new AbortController()
    const stop = (source.clock ?? systemClock).after(() => controller.abort(),60_000)
    const timeout = new Promise<never>((_,reject) => controller.signal.addEventListener('abort',() => reject(Error('Timeout'))))
    try {
      await Promise.race([options.reopen({ id, profile, executable },controller.signal,release),timeout])
    } catch {
      if (current.pending()?.id === id) current.fail(id,controller.signal.aborted ? 'timeout' : 'failed')
      await options.recover?.()
    } finally {
      stop()
    }
  } finally {
    release()
  }
}
