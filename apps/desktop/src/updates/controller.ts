import type { UpdateAction, UpdateOutcome, UpdateSnapshot } from '@mirai/contracts'
import type { UpdateCache } from './cache.ts'
import { check, retryTime, systemClock, type CheckResult, type UpdateSource } from './check.ts'
import { downloader, restorePackage } from './download.ts'
import type { Offer, SignedRelease } from './manifest.ts'
import { schedule } from './schedule.ts'

type Candidate = { offer:Offer; signed:SignedRelease }
export type VerifiedPackage = Candidate & { path:string }
type Options = UpdateSource & {
  packaged:boolean
  cache:UpdateCache
  status:() => Promise<Omit<UpdateSnapshot['blockers'],'unknown'>>
  prepare:(pkg:VerifiedPackage) => Promise<UpdateSnapshot['prepareError']|void>
  openNotes:(url:string) => Promise<void>
  attempt?:UpdateOutcome
  confirming?:boolean
  reconfirm?:() => Promise<UpdateOutcome|undefined>
}

const unknown = { turns:0, terminals:0, otherClient:false, unknown:true }

export function updateController(options:Options) {
  const { cache, clock=systemClock, installed, attempt } = options
  const state:UpdateSnapshot = {
    revision:0, installed:installed.version, checkState:'idle', deferred:false, downloadState:'idle',
    received:0, blockers:unknown, preparing:false, actions:[],
    attempt:attempt && { version:attempt.version, result:attempt.result },
  }
  const listeners = new Set<(value:UpdateSnapshot) => void>()
  let candidate:Candidate|undefined
  let stopReminder:(() => void)|undefined
  let stopPolling:(() => void)|undefined
  let generation = 0
  let disposed = false
  let confirming = options.confirming

  // The same deadline applies to metadata, redirects and package requests.
  const transport:typeof fetch = async (url,init) => {
    if (state.retryAt && state.retryAt > clock.now()) throw Error('Rate limited')
    state.retryAt = undefined
    const response = await (options.transport ?? fetch)(url,init)
    const until = retryTime(response,clock.now())
    if (!disposed && until && until > (state.retryAt ?? 0)) {
      state.retryAt = until
      try { cache.saveCheck({ ...cache.check, retryAt:until }) }
      catch { /* Keep enforcing the deadline in memory on a read-only profile. */ }
    }
    return response
  }

  function actions() {
    const allowed:UpdateAction[] = ['check']
    if (state.preparing || confirming) return allowed
    if (candidate) allowed.push('notes')
    if (options.manualInstall) {
      if (candidate && !state.deferred) allowed.push('defer')
      return allowed
    }
    if (state.attempt && state.attempt.result !== 'success') {
      allowed.push('retry')
    } else if (candidate) {
      if (state.downloadState === 'idle') {
        if (!state.deferred) allowed.push('defer')
        allowed.push('download')
      }
      if (state.downloadState === 'downloading') allowed.push('cancel')
      if (state.downloadState === 'failed') allowed.push('retry')
      const { turns, terminals, otherClient, unknown } = state.blockers
      if (state.downloadState === 'ready' && !turns && !terminals && !otherClient && !unknown) allowed.push('install')
    }
    return allowed
  }

  function snapshot() {
    return structuredClone({ ...state, actions:actions() })
  }

  function publish() {
    if (disposed) return
    state.revision++
    for (const listener of listeners) listener(snapshot())
  }

  function setOffer(next?:Candidate) {
    candidate = next
    stopReminder?.()
    state.offer = undefined
    state.deferred = false
    if (!next) return
    const { offerId, platform, arch, size, version, tag } = next.offer
    state.offer = { offerId, platform, arch, size, version,
      ...(options.manualInstall && platform==='linux' ? {appImage:true} : {}) }
    state.deferred = cache.deferred(tag)
    stopReminder = cache.onReminder(tag, () => {
      if (candidate !== next) return
      state.deferred = false
      publish()
    })
  }

  async function refreshBlockers() {
    if (disposed || state.preparing || state.downloadState !== 'ready') return
    stopPolling?.()
    const current = ++generation
    let blockers = unknown
    try {
      const { turns, terminals, otherClient } = await options.status()
      blockers = { turns, terminals, otherClient, unknown:false }
    } catch { /* An unavailable service cannot authorize the installation. */ }
    if (current !== generation || disposed) return
    const before = state.blockers
    state.blockers = blockers
    if (before.turns !== blockers.turns || before.terminals !== blockers.terminals ||
        before.otherClient !== blockers.otherClient || before.unknown !== blockers.unknown) publish()
    stopPolling = clock.after(() => void refreshBlockers(), 1000)
  }

  async function ready(pkg:Candidate) {
    setOffer(pkg)
    state.downloadState = 'ready'
    state.received = pkg.offer.size
    state.blockers = unknown
    publish()
    await refreshBlockers()
  }

  async function restore() {
    if (options.manualInstall || !cache.ready) return
    state.downloadState = 'verifying'
    const pkg = await restorePackage(cache, options)
    if (disposed) return
    if (pkg) void ready(pkg)
    else state.downloadState = 'idle'
  }

  const opening = options.packaged ? restore() : Promise.resolve()
  async function query():Promise<CheckResult> {
    state.checkRevision = state.revision + 1
    state.checkState = 'checking'
    state.checkFailure = undefined
    publish()
    let result:CheckResult
    try {
      result = await check({ ...options, transport, previous:cache.check })
      if (result.state !== 'error') await opening
    } catch {
      result = { state:'error', cache:{} }
    }
    if (disposed) return result
    if (state.retryAt && state.retryAt > clock.now()) result.cache.retryAt = state.retryAt
    try { cache.saveCheck(result.cache) }
    catch { /* A storage error cannot supersede a conclusive release check. */ }
    state.checkState = result.state
    state.checkFailure = result.state === 'error' ? result.failure : undefined
    state.retryAt = result.cache.retryAt
    if (!state.preparing && result.state !== 'error') {
      const replaced = result.state === 'available' && candidate?.offer.tag === result.offer.tag &&
        candidate.offer.offerId !== result.offer.offerId
      if (result.state !== 'available' || replaced) {
        transfer.cancel()
        if (candidate && cache.ready?.offerId === candidate.offer.offerId) {
          try { cache.discard() }
          catch { /* Revoke the offer even when the file is locked. */ }
        }
        reset()
        setOffer()
      }
      if (result.state === 'available' && (state.downloadState === 'idle' || state.downloadState === 'failed')) {
        if (candidate?.offer.offerId !== result.offer.offerId) reset()
        setOffer(result)
      }
    }
    publish()
    return result
  }

  function reset() {
    generation++
    stopPolling?.()
    state.downloadState = 'idle'
    state.received = 0
    state.failure = undefined
    state.prepareError = undefined
    state.blockers = unknown
  }

  let last = 0
  const transfer = downloader({ ...options, transport, progress(received,total) {
    if (disposed || !received || state.downloadState !== 'downloading') return
    if (received === total) state.downloadState = 'verifying'
    else if (state.received && clock.now()-last < 100) return
    last = clock.now()
    state.received = received
    publish()
  } })

  function fail(reason:UpdateSnapshot['failure']) {
    reset()
    state.downloadState = 'failed'
    state.failure = reason
    publish()
  }

  async function download(selected:Candidate) {
    reset()
    state.downloadState = 'downloading'
    publish()
    const result = await transfer.start(selected.offer,selected.signed).catch(() => ({ state:'failed', reason:'disk' } as const))
    if (disposed || candidate !== selected) return
    if (result.state === 'ready') return ready(selected)
    if (result.state === 'failed') return fail(result.reason)
    reset()
    publish()
  }

  async function install(selected:Candidate) {
    generation++
    stopPolling?.()
    state.preparing = true
    state.prepareError = undefined
    publish()
    try {
      const pkg = await restorePackage(cache,options)
      if (disposed) return
      if (!pkg || pkg.offer.offerId !== selected.offer.offerId) {
        state.preparing = false
        return fail('integrity')
      }
      const error = await options.prepare(pkg)
      if (!error) return
      state.prepareError = error
    } catch {
      state.prepareError = 'helper'
    }
    state.preparing = false
    await ready(selected)
  }

  const timer = schedule({ packaged:options.packaged, run:query, clock })
  let retrying = false
  async function retryAttempt() {
    if (retrying) return
    retrying = true
    try {
      const result = await timer.check()
      if (!disposed && result.state === 'current' && state.attempt?.version === installed.version && options.reconfirm) {
        try {
          const outcome = await options.reconfirm()
          if (outcome?.version === installed.version) state.attempt = { version:outcome.version, result:outcome.result }
        } catch { state.attempt = { version:installed.version, result:'unavailable' } }
        publish()
        return
      }
      if (disposed || result.state !== 'available') return
      reset()
      state.downloadState = 'verifying'
      publish()
      const pkg = await restorePackage(cache, options)
      if (disposed) return
      state.attempt = undefined
      if (pkg?.offer.offerId === result.offer.offerId) return await ready(pkg)
      setOffer(result)
      reset()
      publish()
    } finally {
      retrying = false
    }
  }

  async function act(action:UpdateAction,offerId?:string) {
    if (disposed) throw Error('Update controller closed')
    if (action === 'check' && offerId === undefined) {
      await timer.check()
      return
    }
    const selected = candidate
    if (selected?.offer.offerId !== offerId) throw Error('Stale offer')
    if (action === 'download' && state.downloadState === 'downloading' || action === 'install' && state.preparing) return
    if (!actions().includes(action)) throw Error('Invalid update action')
    if (action === 'retry' && state.attempt && state.attempt.result !== 'success') return retryAttempt()
    if (!selected) throw Error('No offer')
    switch (action) {
      case 'notes': return options.openNotes('https://github.com/Wuerike/mirai/releases/tag/'+selected.offer.tag)
      case 'defer':
        cache.defer(selected.offer.tag)
        setOffer(selected)
        publish()
        return
      case 'download': case 'retry': return download(selected)
      case 'cancel': transfer.cancel(); return
      case 'install': return install(selected)
      default: throw Error('Invalid update action')
    }
  }

  return {
    snapshot, act, refreshBlockers, resume:timer.resume,
    setAttempt(outcome:UpdateOutcome|undefined) {
      confirming = false
      state.attempt = outcome && { version:outcome.version, result:outcome.result }
      publish()
    },
    subscribe(listener:(value:UpdateSnapshot) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      disposed = true
      timer.stop()
      transfer.cancel()
      stopPolling?.()
      stopReminder?.()
      listeners.clear()
    },
  }
}
