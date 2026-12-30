import { randomUUID } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { type CheckCache, systemClock } from './check.ts'
import type { Offer, SignedRelease } from './manifest.ts'
import { stableVersion } from './release.ts'

const day = 24 * 60 * 60 * 1000
const partial = /^[a-f0-9-]{36}\.part$/
const complete = /^([a-f0-9]{64})\.(exe|pkg|deb)$/
const steps = ['prepare', 'shutdown', 'verify', 'install', 'reopen', 'confirm', 'recovery'] as const
const results = ['started', 'success', 'failed', 'denied', 'interrupted', 'timeout', 'mismatch', 'unavailable', 'restart-required'] as const
type Event = { from:string; to:string; step:typeof steps[number]; result:typeof results[number] }
type Ready = { offerId:string; signed:SignedRelease }

function hasMetadata(value?: SignedRelease): value is SignedRelease {
  return typeof value?.manifest === 'string' && typeof value.signature === 'string' &&
    !!stableVersion(value.release?.tag_name) && Array.isArray(value.release.assets)
}

export function updateCache(profile: string, clock = systemClock) {
  const directory = join(profile, 'updates')
  mkdirSync(directory, { recursive:true, mode:0o700 })
  if (!lstatSync(directory).isDirectory()) throw Error('Invalid update cache')
  if (process.platform !== 'win32') chmodSync(directory, 0o700)

  function read<T>(file: string, fallback: T): T {
    try {
      const value = JSON.parse(readFileSync(join(directory, file), 'utf8'))
      if (value && typeof value === 'object' && Array.isArray(value) === Array.isArray(fallback)) return value
    } catch { /* Empty or damaged cache. */ }
    return fallback
  }

  function partialPath() {
    return join(directory, `${randomUUID()}.part`)
  }

  function write(file: string, value: unknown) {
    const path = partialPath()
    try {
      writeFileSync(path, JSON.stringify(value), { flag:'wx', mode:0o600 })
      renameSync(path, join(directory, file))
    } finally {
      rmSync(path, { force:true })
    }
  }

  let ready = read<Ready | undefined>('ready.json', undefined)
  if (ready && (!hasMetadata(ready.signed) || typeof ready.offerId !== 'string' || !/^[a-f0-9]{64}$/.test(ready.offerId))) {
    ready = undefined
  }
  for (const name of readdirSync(directory)) {
    const id = complete.exec(name)?.[1]
    if (partial.test(name) || (id && id !== ready?.offerId)) rmSync(join(directory, name), { force:true })
  }

  function packagePath(offer: Offer) {
    const file = offer.offerId + offer.file.slice(offer.file.lastIndexOf('.'))
    if (!complete.test(file)) throw Error('Invalid installer name')
    return join(directory, file)
  }

  function discard(offer?: Offer) {
    if (offer) rmSync(packagePath(offer), { force:true })
    else if (ready) {
      for (const name of readdirSync(directory)) {
        if (complete.exec(name)?.[1] === ready.offerId) rmSync(join(directory, name), { force:true })
      }
    }
    if (ready && (!offer || ready.offerId === offer.offerId)) {
      rmSync(join(directory, 'ready.json'), { force:true })
      ready = undefined
    }
  }

  function publish(path: string, offer: Offer, signed: SignedRelease) {
    if (dirname(path) !== directory || !partial.test(basename(path)) || !lstatSync(path).isFile()) {
      throw Error('Invalid partial file')
    }
    renameSync(path, packagePath(offer))
    const next = { offerId:offer.offerId, signed }
    try {
      write('ready.json', next)
    } catch (error) {
      discard(offer)
      throw error
    }
    ready = next
  }

  const reminders = read<Record<string, number>>('reminders.json', {})
  function remaining(tag: string) {
    const until = reminders[tag]
    return Number.isSafeInteger(until) ? Math.max(0, Math.min(day, until - clock.now())) : 0
  }
  function defer(tag: string) {
    if (!stableVersion(tag)) throw Error('Invalid tag')
    const until = clock.now() + day
    write('reminders.json', { ...reminders, [tag]:until })
    reminders[tag] = until
  }
  function onReminder(tag: string, notify: () => void) {
    let cancel: (() => void) | undefined
    function schedule() {
      const delay = remaining(tag)
      if (delay > 0) cancel = clock.after(schedule, delay)
      else notify()
    }
    if (remaining(tag)) schedule()
    return () => cancel?.()
  }

  function history() {
    return read<(Event & { at:number })[]>('history.json', [])
  }
  function record({ from, to, step, result }: Event) {
    if (!stableVersion(`v${from}`) || !stableVersion(`v${to}`) || !steps.includes(step) || !results.includes(result)) {
      throw Error('Invalid update event')
    }
    write('history.json', [...history(), { from, to, step, result, at:clock.now() }])
  }

  return {
    directory, partialPath, packagePath, publish, discard,
    get attempt():unknown { return read('attempt.json', undefined) },
    saveAttempt(value:object) { write('attempt.json', value) },
    clearAttempt() { rmSync(join(directory,'attempt.json'), { force:true }) },
    get ready() { return ready },
    get check() {
      const { signed, current, etag, retryAt } = read<CheckCache>('check.json', {})
      const saved: CheckCache = {}
      if (typeof retryAt === 'number' && Number.isSafeInteger(retryAt) && retryAt <= 8_640_000_000_000_000) saved.retryAt = retryAt
      if (hasMetadata(signed)) {
        saved.signed = signed
        if (typeof etag === 'string') saved.etag = etag
      } else if (typeof etag === 'string' && stableVersion(current?.tag_name) && current?.draft === false && current.prerelease === false) {
        saved.current = { tag_name:current.tag_name, draft:false, prerelease:false }
        saved.etag = etag
      }
      return saved
    },
    saveCheck(cache: CheckCache) { write('check.json', cache) },
    defer, deferred:(tag: string) => remaining(tag) > 0, onReminder,
    record, get history() { return history() },
  }
}

export type UpdateCache = ReturnType<typeof updateCache>
