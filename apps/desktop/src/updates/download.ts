import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, rm, statfs } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import type { UpdateCache } from './cache.ts'
import { fetchAsset, systemClock, type UpdateSource } from './check.ts'
import { type Offer, readOffer, type SignedRelease } from './manifest.ts'
import { releaseStatus } from './release.ts'

type Failure = 'network' | 'space' | 'timeout' | 'disk' | 'integrity'
export type DownloadResult = { state:'ready'; path:string } | { state:'cancelled' } | { state:'failed'; reason:Failure }
type Options = UpdateSource & {
  cache:UpdateCache
  progress?:(received:number, total:number) => void
  availableSpace?:() => Promise<number>
}

function authentic(offer: Offer, signed: SignedRelease, source: UpdateSource) {
  return isDeepStrictEqual(readOffer(signed, source.publicKey, source.installed), offer)
}

export async function verifyPackage(path: string, offer: Offer, signed: SignedRelease, source: UpdateSource) {
  try {
    if (!authentic(offer, signed, source) || !(await lstat(path)).isFile()) return false
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const info = await file.stat()
      if (!info.isFile() || info.size !== offer.size) return false
      const hash = createHash('sha256')
      let size = 0
      for await (const chunk of file.createReadStream({ autoClose:false })) {
        size += chunk.length
        if (size > offer.size) return false
        hash.update(chunk)
      }
      return size === offer.size && hash.digest('hex') === offer.sha256
    } finally {
      await file.close()
    }
  } catch { return false }
}

export async function restorePackage(cache: UpdateCache, source: UpdateSource) {
  const saved = cache.ready
  if (!saved) return
  const offer = readOffer(saved.signed, source.publicKey, source.installed)
  if (!offer || offer.offerId !== saved.offerId) {
    // The reopened app reconciles an installed version with its pending attempt.
    if (releaseStatus(saved.signed.release, source.installed.version) !== 'current') cache.discard()
    return
  }
  const path = cache.packagePath(offer)
  if (!await verifyPackage(path, offer, saved.signed, source)) {
    cache.discard(offer)
    return
  }
  return { path, offer, signed:saved.signed }
}

async function freeBytes(directory: string) {
  const { bavail, bsize } = await statfs(directory)
  return bavail * bsize
}

async function transfer(options: Options, offer: Offer, signed: SignedRelease, controller: AbortController): Promise<DownloadResult> {
  const { cache, clock = systemClock, transport, progress, availableSpace = () => freeBytes(cache.directory) } = options
  const { signal } = controller
  const failed = (reason: Failure): DownloadResult => ({ state:'failed', reason })
  if (!authentic(offer, signed, options)) return failed('integrity')
  const path = cache.partialPath()
  let partial = false
  let failure: Failure = 'disk'
  let clear: (() => void) | undefined
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  const reset = () => {
    clear?.()
    clear = clock.after(() => controller.abort('timeout'), 60_000)
  }

  try {
    progress?.(0, offer.size)
    if (await availableSpace() < offer.size) return failed('space')
    signal.throwIfAborted()
    const file = await open(path, 'wx', 0o600)
    partial = true
    try {
      signal.throwIfAborted()
      failure = 'network'
      reset()
      const stopped = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => {
          reject(signal.reason)
          void reader?.cancel().catch(() => {})
        }, { once:true })
      })
      const response = await Promise.race([fetchAsset(offer.tag, offer.file, signal, transport), stopped])
      reader = response.body?.getReader()
      if (response.status !== 200 || !reader) return failed('network')
      const length = response.headers.get('content-length')
      if (length != null && Number(length) !== offer.size) return failed('integrity')
      let received = 0
      const hash = createHash('sha256')
      while (true) {
        failure = 'network'
        const { done, value } = await reader.read()
        signal.throwIfAborted()
        if (done) break
        if (!value.length) continue
        reset()
        received += value.length
        if (received > offer.size) return failed('integrity')
        failure = 'disk'
        await file.writeFile(value)
        signal.throwIfAborted()
        hash.update(value)
        progress?.(received, offer.size)
      }
      if (received !== offer.size || hash.digest('hex') !== offer.sha256) return failed('integrity')
    } finally {
      clear?.()
      await file.close()
    }
    signal.throwIfAborted()
    failure = 'disk'
    cache.publish(path, offer, signed)
    partial = false
    return { state:'ready', path:cache.packagePath(offer) }
  } catch (error) {
    if (signal.aborted) return signal.reason === 'timeout' ? failed('timeout') : { state:'cancelled' }
    return failed((error as NodeJS.ErrnoException)?.code === 'ENOSPC' ? 'space' : failure)
  } finally {
    void reader?.cancel().catch(() => {})
    if (partial) await rm(path, { force:true })
  }
}

export function downloader(options: Options) {
  let active: { controller:AbortController; result:Promise<DownloadResult> } | undefined
  return {
    start(offer: Offer, signed: SignedRelease) {
      if (active) return active.result
      const controller = new AbortController()
      const result = transfer(options, offer, signed, controller).finally(() => { active = undefined })
      active = { controller, result }
      return result
    },
    cancel() { active?.controller.abort('cancelled') },
  }
}
