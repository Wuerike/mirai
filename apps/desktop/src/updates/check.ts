import type { KeyObject } from 'node:crypto'
import { installerFiles } from '../../packaging/targets.ts'
import { type Installation, type Offer, type PublishedRelease, readOffer, type SignedRelease } from './manifest.ts'
import { releaseStatus, stableVersion } from './release.ts'

const latest = 'https://api.github.com/repos/Wuerike/mirai/releases/latest'
const assets = 'https://github.com/Wuerike/mirai/releases/download/'
const redirectHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com'])
const metadataFiles = ['mirai-update.json', 'mirai-update.sig']
const manifestLimit = 64 * 1024

export const systemClock = {
  now:() => Date.now(),
  after(callback: () => void, ms: number) {
    const timer = setTimeout(callback, ms)
    return () => clearTimeout(timer)
  },
}

export type CheckCache = { retryAt?:number; etag?:string; signed?:SignedRelease }
export type CheckResult = { cache:CheckCache } & (
  { state:'available'; offer:Offer; signed:SignedRelease } |
  { state:'current'|'unavailable'|'error' }
)
export type UpdateSource = {
  manualInstall?:boolean
  publicKey:KeyObject
  installed:Installation
  transport?:typeof fetch
  clock?:typeof systemClock
}

function request(url: string, signal: AbortSignal, transport: typeof fetch, api = false, etag?: string) {
  const headers = new Headers({
    'User-Agent':'Mirai',
    Accept:api ? 'application/vnd.github+json' : 'application/octet-stream',
  })
  if (etag) headers.set('If-None-Match', etag)
  return transport(url, { headers, credentials:'omit', redirect:'manual', signal })
}

export async function fetchAsset(tag: string, file: string, signal: AbortSignal, transport = fetch) {
  const version = stableVersion(tag)
  if (!version || !(metadataFiles.includes(file) || installerFiles(version).some(item => item.file === file))) {
    throw Error('Invalid asset')
  }
  let url = `${assets}${tag}/${file}`
  for (let count = 0; count < 5; count++) {
    signal.throwIfAborted()
    const response = await request(url, signal, transport)
    if (![301, 302, 303, 307, 308].includes(response.status)) return response
    await response.body?.cancel()
    const next = new URL(response.headers.get('location') ?? '')
    if (next.protocol !== 'https:' || next.username || next.password || next.port || !redirectHosts.has(next.hostname)) {
      throw Error('Invalid asset redirect')
    }
    url = next.href
  }
  throw Error('Too many redirects')
}

export function retryTime(response: Response, now: number) {
  const wait = response.headers.get('retry-after')
  let until = 0
  if (wait) until = /^\d+$/.test(wait) ? now + Number(wait) * 1000 : Date.parse(wait) || 0
  if (response.status === 429 || response.status === 403 || response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000
    if (Number.isSafeInteger(reset)) until = Math.max(until, reset)
  }
  return Number.isSafeInteger(until) && until > now ? until : undefined
}

async function limited(response: Response, max: number) {
  if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel()
    throw Error('Invalid metadata response')
  }
  let size = 0
  const chunks = []
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > max) throw Error('Metadata too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

export async function check({ installed, publicKey, previous = {}, transport = fetch, clock = systemClock }:
    UpdateSource & { previous?:CheckCache }): Promise<CheckResult> {
  if (previous.retryAt && previous.retryAt > clock.now()) return { state:'error', cache:previous }
  const controller = new AbortController()
  const cache: CheckCache = {}
  const error: CheckResult = { state:'error', cache }
  const unavailable: CheckResult = { state:'unavailable', cache }
  let clear: () => void = () => {}
  const expired = new Promise<CheckResult>(resolve => {
    clear = clock.after(() => { controller.abort(); resolve(error) }, 15_000)
  })

  function rememberLimit(response: Response) {
    const until = retryTime(response, clock.now())
    if (until) cache.retryAt = Math.max(cache.retryAt ?? 0, until)
  }

  async function query(): Promise<CheckResult> {
    const saved = previous.signed
    const cached = saved && readOffer(saved, publicKey, installed)
    if (cached && previous.etag && /^(?:W\/)?"[\w.-]{1,128}"$/.test(previous.etag)) {
      cache.etag = previous.etag
      cache.signed = saved
    }
    const response = await request(latest, controller.signal, transport, true, cache.etag)
    rememberLimit(response)
    if (response.status === 304) {
      return cache.etag && cached && saved ? { state:'available', offer:cached, signed:saved, cache } : error
    }
    const bytes = await limited(response, 1024 * 1024)
    const release: PublishedRelease = JSON.parse(bytes.toString('utf8'))
    delete cache.etag
    delete cache.signed
    const state = releaseStatus(release, installed.version)
    if (state !== 'newer') return { state, cache }
    if (!Array.isArray(release.assets)) return unavailable
    const values: string[] = []
    for (const file of metadataFiles) {
      const matches = release.assets.filter(asset => asset?.name === file)
      const max = file === 'mirai-update.sig' ? 64 : manifestLimit
      if (matches.length !== 1 || !Number.isSafeInteger(matches[0].size) ||
          matches[0].size <= 0 || matches[0].size > max) return unavailable
      const asset = await fetchAsset(release.tag_name, file, controller.signal, transport)
      rememberLimit(asset)
      if (asset.status === 404) {
        await asset.body?.cancel()
        return unavailable
      }
      const data = await limited(asset, max)
      if (data.length !== matches[0].size) return unavailable
      values.push(data.toString('base64'))
    }
    const { draft, prerelease, tag_name } = release
    const assets = release.assets.map(({ name, size, digest }) => digest === undefined ? { name, size } : { name, size, digest })
    const signed = { release:{ draft, prerelease, tag_name, assets }, manifest:values[0], signature:values[1] }
    const offer = readOffer(signed, publicKey, installed)
    if (!offer) return unavailable
    cache.signed = signed
    cache.etag = response.headers.get('etag') ?? undefined
    return { state:'available', offer, signed, cache }
  }
  try {
    return await Promise.race([query(), expired])
  } catch {
    return error
  } finally {
    clear()
  }
}
