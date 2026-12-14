import { createHash, randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { SERVICE_API_REVISION, type Data, type UpdateOutcome } from '@mirai/contracts'
import type { UpdateCache } from './cache.ts'
import type { UpdateSource } from './check.ts'
import type { VerifiedPackage } from './controller.ts'
import { readOffer } from './manifest.ts'
import { stableVersion } from './release.ts'

type Entry = Parameters<UpdateCache['record']>[0]
type Attempt = Entry & { id:string; platform:string; arch:string; offerId:string }
type Confirmation = { id?:string; service?:Data|null; expectedBuild?:string }
const stages = ['prepare','shutdown','verify','install','reopen','recovery']
const outcomes = ['success','failed','denied','interrupted','restart-required','timeout','unavailable','mismatch']

export function updateAttempts(cache:UpdateCache, source:UpdateSource) {
  const profile = createHash('sha256').update(realpathSync(cache.directory)).digest('hex')
  const { installed, publicKey } = source

  function pending():Attempt|undefined {
    const value = cache.attempt as (Attempt & {profile:string})|undefined
    if (!value || value.profile !== profile) return
    const { id, from, to, platform, arch, offerId, step, result } = value
    if (typeof id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ||
        typeof offerId !== 'string' || !/^[a-f0-9]{64}$/.test(offerId) ||
        typeof platform !== 'string' || typeof arch !== 'string' ||
        typeof from !== 'string' || typeof to !== 'string' || !stableVersion('v'+from) || !stableVersion('v'+to) ||
        !stages.includes(step) || !(result === 'started' || outcomes.includes(result))) return
    return { id, from, to, platform, arch, offerId, step, result }
  }

  function save(attempt:Attempt) {
    cache.saveAttempt({ ...attempt, profile })
    cache.record(attempt)
    return attempt
  }

  function begin(pkg:VerifiedPackage) {
    const previous = pending()
    const saved = cache.ready
    if (previous?.result === 'started' || !saved || saved.offerId !== pkg.offer.offerId ||
        !isDeepStrictEqual(readOffer(saved.signed,publicKey,installed),pkg.offer) ||
        !isDeepStrictEqual(readOffer(pkg.signed,publicKey,installed),pkg.offer) ||
        cache.packagePath(pkg.offer) !== pkg.path) throw Error('Invalid update package')
    const { platform, arch, version:from } = installed
    return save({ id:randomUUID(), from, to:pkg.offer.version, platform, arch, offerId:pkg.offer.offerId,
      step:'prepare', result:'started' })
  }

  function advance(id:string, before:Entry['step'], step:Entry['step'], result:Entry['result']='started') {
    const attempt = pending()
    if (!attempt || attempt.id !== id || attempt.step !== before || attempt.result !== 'started' ||
        attempt.offerId !== cache.ready?.offerId || attempt.from !== installed.version ||
        attempt.platform !== installed.platform || attempt.arch !== installed.arch) throw Error('Invalid update attempt')
    return save({ ...attempt, step, result })
  }

  function reconcile({ id, service, expectedBuild }:Confirmation):UpdateOutcome|undefined {
    const attempt = pending()
    if (!attempt) return
    const { from, to:version, platform, arch, offerId } = attempt
    if (id && id !== attempt.id) return { version, result:'mismatch' }
    if (attempt.result === 'started') {
      save({ ...attempt, result:'interrupted' })
      return { version, result:'interrupted' }
    }
    if (attempt.result !== 'success') return { version, result:attempt.result }

    const saved = cache.ready
    const offer = saved && readOffer(saved.signed,publicKey,{ platform, arch, version:from })
    let result:UpdateOutcome['result'] = 'success'
    if (id !== attempt.id || attempt.step !== 'reopen' || saved?.offerId !== offerId ||
        offer?.offerId !== offerId || offer.version !== version || installed.version !== version ||
        installed.platform !== platform || installed.arch !== arch) result = 'mismatch'
    else if (!service) result = 'unavailable'
    else if (service.environmentId !== 'local' || service.apiRevision !== SERVICE_API_REVISION ||
        !expectedBuild || service.build !== expectedBuild || typeof service.pid !== 'number' ||
        !Number.isSafeInteger(service.pid) || service.pid <= 1) result = 'mismatch'
    cache.record({ from, to:version, step:'confirm', result })
    if (result === 'success') {
      cache.discard()
      cache.clearAttempt()
    }
    return { version, result }
  }

  return {
    pending, begin, reconcile,
    shutdown:(id:string) => advance(id,'prepare','shutdown'),
    claim:(id:string) => advance(id,'shutdown','verify'),
    installing:(id:string) => advance(id,'verify','install'),
    reopen:(id:string,result:'success'|'denied'|'failed'|'restart-required') => advance(id,'install','reopen',result),
    fail(id:string, result:'failed'|'interrupted'|'timeout'='failed') {
      const attempt = pending()
      if (!attempt || attempt.id !== id) throw Error('Invalid update attempt')
      return save({ ...attempt, step:'recovery', result })
    },
  }
}
