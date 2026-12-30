import assert from 'node:assert/strict'
import test from 'node:test'
import { PassThrough } from 'node:stream'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { command, success, SERVICE_API_REVISION } from '@mirai/contracts'
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { signDistribution, verifyDistribution } from '../packaging/manifest.mjs'
import { readOffer } from '../src/updates/manifest.ts'
import { check } from '../src/updates/check.ts'
import { schedule } from '../src/updates/schedule.ts'
import { updateCache } from '../src/updates/cache.ts'
import { downloader, restorePackage, verifyPackage } from '../src/updates/download.ts'
import { releaseStatus } from '../src/updates/release.ts'
import { updateController } from '../src/updates/controller.ts'
import { prepareInstall } from '../src/updates/prepare.ts'
import { updateAttempts } from '../src/updates/attempt.ts'

const stable = { tag_name:'v0.10.0', draft:false, prerelease:false }

test('CHECK-06 0.10.0 supera 0.9.0 e versões iguais ou anteriores não geram oferta', async t => {
  assert.equal(releaseStatus(stable, '0.9.0'), 'newer')
  for (const installed of ['0.10.0', '0.10.1', '0.11.0', '1.0.0']) {
    assert.equal(releaseStatus(stable, installed), 'current')
  }
  assert.equal(releaseStatus({ ...stable, tag_name:'v10.0.0' }, '9.99.99'), 'newer')
  assert.equal(releaseStatus({ ...stable, tag_name:'v0.9.11' }, '0.9.9'), 'newer')
  assert.equal(releaseStatus({ ...stable, tag_name:'v0.9.9007199254740991' }, '0.9.9007199254740990'), 'newer')
  for (const tag of ['v0.9.0','v0.8.99']) {
    await withdrawOffer(t,signed=>{ signed.release.tag_name=tag },'current')
  }
})

test('CHECK-07 rascunho, prévia, sufixo e zero inicial são recusados', () => {
  for (const flag of ['draft', 'prerelease']) {
    for (const value of [true, 'false', undefined]) {
      assert.equal(releaseStatus({ ...stable, [flag]:value }, '0.9.0'), 'unavailable')
    }
  }
  for (const tag_name of ['0.10.0', 'v1.2', 'v1.2.0.0', 'v01.2.0', 'v1.02.0', 'v1.2.00',
    'v1.2.0-rc1', 'v1.2.0+build', 'v1.-2.0', 'v1.2.0\n', 'v1.2.9007199254740992', 'v9007199254740993.1.0', null]) {
    assert.equal(releaseStatus({ ...stable, tag_name }, '0.9.0'), 'unavailable', tag_name)
  }
  assert.equal(releaseStatus(stable, '0.9.9007199254740992'), 'unavailable')
})

const keys = generateKeyPairSync('ed25519')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const keyId = sha256(keys.publicKey.export({ type:'spki', format:'der' }))
const packages = [
  ['linux', 'x64', 'Mirai-0.10.0-linux-x64.deb'],
  ['darwin', 'x64', 'Mirai-0.10.0-macos-x64.pkg'],
  ['win32', 'x64', 'Mirai-0.10.0-windows-x64.exe'],
  ['darwin', 'arm64', 'Mirai-0.10.0-macos-arm64.pkg'],
].map(([platform, arch, file]) => ({ platform, arch, file, size:file.length, sha256:sha256(file) }))
const installed = { version:'0.9.0', platform:'linux', arch:'x64' }
function signedRelease(overrides = {}) {
  const bytes = Buffer.from(JSON.stringify({ schema:1, tag:stable.tag_name, keyId, packages, ...overrides }))
  const signature = sign(null, bytes, keys.privateKey)
  const assets = packages.map(item => ({ name:item.file, size:item.size, digest:'sha256:' + item.sha256 }))
  assets.push({ name:'mirai-update.json', size:bytes.length }, { name:'mirai-update.sig', size:signature.length })
  return { release:{ ...stable, assets }, manifest:bytes.toString('base64'), signature:signature.toString('base64') }
}

test('CHECK-08 pacote ausente, duplicado ou divergente da assinatura não gera oferta', async t => {
  const signed = signedRelease()
  const offer = readOffer(signed, keys.publicKey, installed)
  assert.deepEqual(offer, { ...packages[0], tag:'v0.10.0', version:'0.10.0', offerId:offer.offerId })
  assert.match(offer.offerId, /^[0-9a-f]{64}$/)
  const [first, ...rest] = signed.release.assets
  for (const assets of [rest, [first, first, ...rest], [{ ...first, size:first.size+1 }, ...rest],
    [{ ...first, name:'../' + first.name }, ...rest], [{ ...first, digest:'sha256:' + '0'.repeat(64) }, ...rest]]) {
    assert.equal(readOffer({ ...signed, release:{ ...stable, assets } }, keys.publicKey, installed), undefined)
  }
  assert.equal(readOffer({ ...signed, signature:Buffer.alloc(64).toString('base64') }, keys.publicKey, installed), undefined)
  assert.equal(readOffer({ ...signed, manifest:signedRelease({ tag:'v0.11.0' }).manifest }, keys.publicKey, installed), undefined)
  assert.equal(readOffer(signed, generateKeyPairSync('ed25519').publicKey, installed), undefined)
  assert.equal(readOffer(signed, keys.publicKey, { ...installed, version:'0.10.0' }), undefined)
  assert.equal(readOffer(signed, keys.publicKey, { ...installed, arch:'arm64' }), undefined)
  await withdrawOffer(t,signed=>signed.release.assets.shift(),'unavailable')
  await withdrawOffer(t,signed=>signed.release.assets.push(signed.release.assets[0]),'unavailable')
  await withdrawOffer(t,signed=>{ signed.signature=Buffer.alloc(64).toString('base64') },'unavailable')
})

test('o manifesto assinado exige quatro destinos únicos e conteúdo válido em cada pacote', () => {
  const [linux, ...rest] = packages
  for (const change of [{ arch:'arm64' }, { platform:'freebsd' }, { file:packages[1].file },
    { size:0 }, { size:1.5 }, { size:Number.MAX_SAFE_INTEGER+1 }, { sha256:'z'.repeat(64) }, { sha256:'a'.repeat(63) }]) {
    const signed = signedRelease({ packages:[{ ...linux, ...change }, ...rest] })
    assert.equal(readOffer(signed, keys.publicKey, installed), undefined)
  }
  for (const change of [{ packages:rest }, { packages:[...packages, linux] }, { packages:[linux, linux, ...rest.slice(1)] },
    { tag:'v0.11.0' }, { schema:2 }, { keyId:'wrong' }]) {
    assert.equal(readOffer(signedRelease(change), keys.publicKey, installed), undefined)
  }
})

test('a identidade da oferta inclui o destino e os bytes assinados', () => {
  const ids = new Set()
  for (const item of packages) {
    const offer = readOffer(signedRelease(), keys.publicKey, { ...installed, platform:item.platform, arch:item.arch })
    assert.equal(offer.file, item.file)
    ids.add(offer.offerId)
  }
  assert.equal(ids.size, 4)
  const reordered = signedRelease({ packages:packages.toReversed() })
  assert.equal(ids.has(readOffer(reordered, keys.publicKey, installed).offerId), false)
})

async function temporaryDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), 'mirai-update-'))
  t.after(() => rm(directory, { recursive:true, force:true }))
  return directory
}

async function distribution(t) {
  const directory = await temporaryDirectory(t)
  for (const item of packages) await writeFile(join(directory, item.file), item.file)
  return { directory, tag:stable.tag_name, verifyOnly:true, signing:{ mode:'test', ...keys } }
}

test('RELEASE-01 o manifesto assinado vincula tag, arquivo, sistema, arquitetura, tamanho e SHA-256 dos quatro pacotes', async t => {
  const options = await distribution(t)
  await signDistribution(options)
  const bytes = await readFile(join(options.directory, 'mirai-update.json'))
  const signature = await readFile(join(options.directory, 'mirai-update.sig'))
  assert.equal(verify(null, bytes, keys.publicKey, signature), true)
  const result = JSON.parse(bytes)
  const byName = (a, b) => a.file.localeCompare(b.file)
  assert.deepEqual({ ...result, packages:result.packages.toSorted(byName) },
    { schema:1, tag:'v0.10.0', keyId, packages:packages.toSorted(byName) })
  assert.deepEqual(await verifyDistribution(options), result)
})

test('RELEASE-02 assinatura inválida ou artefato ausente impede publicação', async t => {
  const options = await distribution(t)
  const file = join(options.directory, packages[0].file)
  await signDistribution(options)
  await writeFile(join(options.directory, 'mirai-update.sig'), Buffer.alloc(64))
  await assert.rejects(verifyDistribution(options))
  await signDistribution(options)
  await writeFile(file, 'x'.repeat(packages[0].size))
  await assert.rejects(verifyDistribution(options))
  await rm(file)
  await assert.rejects(verifyDistribution(options))
  await assert.rejects(signDistribution(options))
})

test('a assinatura recusa tag inválida, instalador extra, chave trocada e ambiente divergente', async t => {
  const options = await distribution(t)
  const other = generateKeyPairSync('ed25519')
  await assert.rejects(signDistribution({ ...options, tag:'v0.10.0-rc1' }))
  await assert.rejects(signDistribution({ ...options, signing:{ ...options.signing, privateKey:other.privateKey } }))
  await assert.rejects(signDistribution({ ...options, verifyOnly:false }))
  await assert.rejects(signDistribution({ ...options, signing:{ ...options.signing, mode:'production' } }))
  await writeFile(join(options.directory, 'Mirai-0.9.0-windows-x64.exe'), 'stale')
  await assert.rejects(signDistribution(options))
  await assert.rejects(readFile(join(options.directory, 'mirai-update.json')), { code:'ENOENT' })
})

const latest = 'https://api.github.com/repos/Wuerike/mirai/releases/latest'
const assets = 'https://github.com/Wuerike/mirai/releases/download/v0.10.0/'
const metadata = [latest, assets + 'mirai-update.json', assets + 'mirai-update.sig']
const etag = 'W/"ab0123"'
function github(signed = signedRelease()) {
  const requests = []
  async function transport(url, init) {
    requests.push({ url, init })
    if (url === latest) return Response.json(signed.release, { headers:{ etag } })
    if (url === metadata[1]) return new Response(Buffer.from(signed.manifest, 'base64'))
    if (url === metadata[2]) return new Response(Buffer.from(signed.signature, 'base64'))
    throw Error('URL inesperada')
  }
  return { installed, publicKey:keys.publicKey, transport, requests }
}

function fakeClock() {
  let now = 1_800_000_000_000
  const pending = new Map()
  function tick(ms) {
    now += ms
    for (const [callback, at] of [...pending]) {
      if (at > now) continue
      pending.delete(callback)
      callback()
    }
  }
  function after(callback, ms) {
    pending.set(callback, now + ms)
    return () => pending.delete(callback)
  }
  return { now:() => now, tick, after }
}

test('CHECK-11 pedidos de metadados não levam credenciais nem dados de trabalho', async () => {
  const options = github()
  const result = await check({ ...options, token:'secret', project:'project path', activityId:'activity' })
  assert.equal(result.state, 'available')
  assert.deepEqual(options.requests.map(request => request.url), metadata)
  for (const { init } of options.requests) {
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'manual')
    assert.equal(init.body, undefined)
    assert.deepEqual(Object.fromEntries(new Headers(init.headers)), {
      accept:init === options.requests[0].init ? 'application/vnd.github+json' : 'application/octet-stream',
      'user-agent':'Mirai',
    })
  }
})

test('FETCH-01 antes de Baixar só há tráfego de metadados', async () => {
  const options = github()
  const { state, offer } = await check(options)
  assert.equal(state, 'available')
  assert.equal(offer.file, packages[0].file)
  assert.equal(offer.size, packages[0].size)
  assert.deepEqual(options.requests.map(request => request.url), metadata)
})

test('CHECK-10 o prazo da API impede novas requisições inclusive manuais até vencer', async t => {
  for (const headers of [{ 'Retry-After':'30' }, { 'Retry-After':new Date(1_800_000_030_000).toUTCString() },
    { 'X-RateLimit-Remaining':'0', 'X-RateLimit-Reset':'1800000030' }]) {
    const clock = fakeClock()
    const options = github()
    const blocked = await check({ ...options, clock, transport:async () => new Response('', { status:429, headers }) })
    assert.equal(blocked.state, 'error')
    assert.equal(blocked.cache.retryAt, clock.now() + 30_000)
    clock.tick(29_999)
    const manual = await check({ ...options, clock, previous:blocked.cache })
    assert.equal(manual.state, 'error')
    assert.equal(manual.cache.retryAt, blocked.cache.retryAt)
    assert.deepEqual(options.requests, [])
    clock.tick(1)
    assert.equal((await check({ ...options, clock, previous:manual.cache })).state, 'available')
    assert.deepEqual(options.requests.map(request => request.url), metadata)
  }
  for (const limit of ['latest','package']) {
    const remote = github()
    let downloads=0, throttle=false
    const app=await controlled(t,{transport:async (url,init)=>{
      const isPackage=url.endsWith('.deb')
      if (isPackage) downloads++
      if (throttle && (isPackage ? limit==='package' : url===latest && limit==='latest')) {
        return new Response(null,{status:429,headers:{'Retry-After':'420'}})
      }
      return isPackage ? new Response(payload) : remote.transport(url,init)
    }})
    await app.act('check')
    const {offerId}=app.snapshot().offer
    throttle=true
    if (limit==='latest') await app.act('check')
    else await app.act('download',offerId)
    throttle=false
    const until=app.clock.now()+420_000
    assert.equal(app.snapshot().retryAt,until)
    assert.equal(updateCache(app.profile,app.clock).check.retryAt,until)
    app.clock.tick(419_999)
    await app.act('check')
    await app.act(limit==='latest'?'download':'retry',offerId)
    assert.equal(downloads,limit==='latest'?0:1)
    assert.equal(remote.requests.length,3)
    assert.equal(app.snapshot().downloadState,'failed')
    app.clock.tick(1)
    await app.act('retry',offerId)
    assert.equal(app.snapshot().downloadState,'ready')
    assert.equal(downloads,limit==='latest'?1:2)
  }
})

test('304 só reaproveita uma resposta com ETag e assinatura revalidada', async () => {
  const options = github()
  const first = await check(options)
  assert.equal(first.cache.etag, etag)
  let sent
  const transport = async (_url, init) => {
    sent = new Headers(init.headers).get('if-none-match')
    return new Response(null, { status:304 })
  }
  const again = await check({ ...options, transport, previous:first.cache })
  assert.equal(sent, etag)
  assert.equal(again.state, 'available')
  assert.deepEqual(again.offer, first.offer)
  assert.equal((await check({ ...options, transport })).state, 'error')
  assert.equal(sent, null)
  const tampered = { ...first.cache, signed:{ ...first.cache.signed, signature:'invalid' } }
  assert.equal((await check({ ...options, transport, previous:tampered })).state, 'error')
  assert.equal(sent, null)
})

test('consulta distingue versão atual, metadados indisponíveis e erro de rede', async () => {
  const options = github()
  assert.equal((await check({ ...options, installed:{ ...installed, version:'0.10.0' } })).state, 'current')
  assert.deepEqual(options.requests.map(request => request.url), [latest])
  const signed = signedRelease()
  signed.release.assets.pop()
  assert.equal((await check(github(signed))).state, 'unavailable')
  signed.release.assets.push({ name:'mirai-update.sig', size:64 })
  signed.release.assets[0].size++
  assert.equal((await check(github(signed))).state, 'unavailable')
  assert.equal((await check({ ...options, transport:async () => { throw Error('offline') } })).state, 'error')
})

test('ETag de uma versão atual sobrevive à reabertura e é revalidado após trocar a versão instalada', async t => {
  const options = github()
  const profile = await temporaryDirectory(t)
  const current = { ...options, installed:{ ...installed, version:'0.10.0' } }
  const first = await check(current)
  assert.equal(first.state,'current')
  const cache = updateCache(profile)
  cache.saveCheck(first.cache)
  const previous = updateCache(profile).check
  assert.equal(previous.etag,etag)
  const again = await check({ ...current, previous, transport:async (url,init) => {
    assert.equal(url,latest)
    assert.equal(init.headers.get('if-none-match'),etag)
    return new Response(null,{ status:304 })
  } })
  assert.equal(again.state,'current')
  options.requests.length = 0
  assert.equal((await check({ ...options, previous:again.cache })).state,'available')
  assert.equal(options.requests[0].init.headers.get('if-none-match'),null)
  assert.deepEqual(options.requests.map(request => request.url),metadata)
})

test('a verificação registra a causa e exibe mensagens distintas para certificado, rede, limite e resposta', async t => {
  const warnings = t.mock.method(console,'warn',() => {})
  const fail = code => async () => { throw new TypeError('fetch failed', { cause:{ code } }) }
  for (const [failure,transport,text] of [
    ['certificate',fail('SELF_SIGNED_CERT_IN_CHAIN'),/certificado/],
    ['network',fail('ECONNRESET'),/conexão/],
    ['rate-limit',async () => new Response(null,{ status:429 }),/GitHub/],
    ['response',async () => new Response('not JSON'),/resposta inválida/],
  ]) {
    const app = await controlled(t,{ transport })
    await app.act('check')
    const state = app.snapshot()
    assert.equal(state.checkState,'error')
    assert.equal(state.checkFailure,failure)
    assert.match(updateCheckError(state,'pt-BR'),text)
  }
  assert.deepEqual(warnings.mock.calls[0].arguments,['Update check failed','certificate','SELF_SIGNED_CERT_IN_CHAIN'])
})

test('a consulta inteira expira em 15 segundos incluindo a leitura de ativos', async () => {
  const options = github()
  const clock = fakeClock()
  const waiting = Promise.withResolvers()
  const transport = async (url, init) => {
    if (url === latest) {
      clock.tick(10_000)
      return options.transport(url, init)
    }
    waiting.resolve(init.signal)
    return new Promise(() => {})
  }
  const pending = check({ ...options, clock, transport })
  const signal = await waiting.promise
  clock.tick(4_999)
  assert.equal(signal.aborted, false)
  clock.tick(1)
  assert.equal(signal.aborted, true)
  assert.equal((await pending).state, 'error')
})

test('metadados têm limite de bytes e cada redirecionamento exige HTTPS em um domínio autorizado', async () => {
  const options = github()
  const tooLong = JSON.stringify(signedRelease().release) + ' '.repeat(2 * 1024 * 1024)
  const transport = (url, init) => url === latest ? new Response(tooLong) : options.transport(url, init)
  assert.equal((await check({ ...options, transport })).state, 'error')
  for (const location of ['http://release-assets.githubusercontent.com/example', 'https://github.com.example.org/',
    'https://example.org/', 'https://me@objects.githubusercontent.com/file', 'https://objects.githubusercontent.com:8888/file']) {
    const calls = []
    const redirect = async (url, init) => {
      calls.push(url)
      if (url === latest) return options.transport(url, init)
      if (url === metadata[1]) return Response.redirect('https://release-assets.githubusercontent.com/public')
      return Response.redirect(location)
    }
    assert.equal((await check({ ...options, transport:redirect })).state, 'error')
    assert.deepEqual(calls, [latest, metadata[1], 'https://release-assets.githubusercontent.com/public'])
  }
})

test('CHECK-01 abrir o desktop instalado inicia uma consulta pública em segundo plano', async t => {
  const options = github()
  const start = packaged => schedule({ packaged, run:() => check(options), clock:fakeClock() })
  const development = start(false)
  t.after(development.stop)
  assert.deepEqual(options.requests, [])
  const installedApp = start(true)
  t.after(installedApp.stop)
  assert.deepEqual(options.requests.map(request => request.url), [latest])
  assert.equal((await installedApp.check()).state, 'available')
  assert.deepEqual(options.requests.map(request => request.url), metadata)
})

const hour = 3_600_000
function timedChecks() {
  const clock = fakeClock()
  const started = clock.now()
  const times = []
  const run = async () => {
    times.push((clock.now() - started) / hour)
    return { state:'current', cache:{} }
  }
  return { clock, times, app:schedule({ packaged:true, run, clock }) }
}

test('CHECK-02 consultas em 0 h, 6 h e 12 h preservam a agenda apesar da consulta manual', async () => {
  const { clock, times, app } = timedChecks()
  await app.check()
  clock.tick(2 * hour)
  await app.check()
  clock.tick(4 * hour - 1)
  assert.deepEqual(times, [0, 2])
  clock.tick(1)
  assert.deepEqual(times, [0, 2, 6])
  await app.check()
  clock.tick(6 * hour)
  assert.deepEqual(times, [0, 2, 6, 12])
  app.stop()
  await app.check()
  clock.tick(6 * hour)
  assert.deepEqual(times, [0, 2, 6, 12])
})

test('CHECK-05 após falha concorrente, nova consulta pode concluir sem retomar a agenda parada', async t => {
  const clock = fakeClock()
  const waiting = Promise.withResolvers()
  let calls = 0
  const app = schedule({ packaged:true, clock, run:async () => {
    if (++calls === 1) return waiting.promise
    return { state:'current', cache:{} }
  } })
  t.after(app.stop)
  const first = app.check()
  const second = app.check()
  assert.equal(calls, 1)
  const failure = Error('transport unavailable')
  waiting.reject(failure)
  for (const result of await Promise.allSettled([first, second])) {
    assert.equal(result.status, 'rejected')
    assert.equal(result.reason, failure)
  }
  assert.equal((await app.check()).state, 'current')
  app.stop()
  clock.tick(12 * hour)
  app.resume()
  assert.equal(calls, 2)
})

test('CHECK-05 pedidos concorrentes recebem a mesma resposta de uma consulta', async t => {
  const options = github()
  const clock = fakeClock()
  const waiting = Promise.withResolvers()
  const transport = async (url, init) => {
    await waiting.promise
    return options.transport(url, init)
  }
  const app = schedule({ packaged:true, clock, run:() => check({ ...options, transport }) })
  t.after(app.stop)
  const first = app.check()
  clock.tick(6 * hour)
  const second = app.check()
  waiting.resolve()
  const [a, b] = await Promise.all([first, second])
  assert.equal(a, b)
  assert.equal(b.state, 'available')
  assert.equal(b.offer.file, packages[0].file)
  assert.deepEqual(options.requests.map(request => request.url), metadata)
})

test('retomar depois de duas janelas perdidas consulta uma vez e volta ao calendário da abertura', async () => {
  const { clock, times, app } = timedChecks()
  await app.check()
  clock.tick(14 * hour)
  app.resume()
  assert.deepEqual(times, [0, 14])
  await app.check()
  clock.tick(4 * hour)
  assert.deepEqual(times, [0, 14, 18])
  app.stop()
})

test('NOTICE-05 o lembrete persiste por 24 h apenas para a tag adiada', async t => {
  const profile = await temporaryDirectory(t)
  const clock = fakeClock()
  const first = updateCache(profile, clock)
  clock.tick(hour)
  first.defer('v0.10.0')
  clock.tick(24 * hour - 1)
  const reopened = updateCache(profile, clock)
  assert.equal(reopened.deferred('v0.10.0'), true)
  assert.equal(reopened.deferred('v0.11.0'), false)
  assert.equal(updateCache(await temporaryDirectory(t), clock).deferred('v0.10.0'), false)
  clock.tick(1)
  assert.equal(reopened.deferred('v0.10.0'), false)
})

test('NOTICE-07 o aviso reaparece ao vencerem as 24 h com o Mirai aberto', async t => {
  const profile = await temporaryDirectory(t)
  const clock = fakeClock()
  updateCache(profile, clock).defer('v0.10.0')
  clock.tick(6 * hour)
  const reopened = updateCache(profile, clock)
  const notifications = []
  const stop = reopened.onReminder('v0.10.0', () => notifications.push(reopened.deferred('v0.10.0')))
  clock.tick(18 * hour - 1)
  assert.deepEqual(notifications, [])
  clock.tick(1)
  assert.deepEqual(notifications, [false])
  stop()
})

test('RECOVER-06 histórico local registra origem, destino, etapa e resultado sem dados privados', async t => {
  const profile = await temporaryDirectory(t)
  const clock = fakeClock()
  const cache = updateCache(profile, clock)
  const entry = { from:'0.9.0', to:'0.10.0', step:'install', result:'denied' }
  const at = clock.now()
  cache.record({ ...entry, secret:'secret', token:'token', project:'project', conversation:'conversation' })
  clock.tick(500)
  cache.record({ ...entry, step:'reopen', result:'failed' })
  const expected = [{ ...entry, at }, { ...entry, step:'reopen', result:'failed', at:at + 500 }]
  assert.deepEqual(updateCache(profile, clock).history, expected)
  assert.deepEqual(JSON.parse(await readFile(join(cache.directory, 'history.json'), 'utf8')), expected)
  assert.throws(() => cache.record({ ...entry, result:'secret data' }))
})

test('o perfil mantém ETag, metadados e janela da API, sem expor o arquivo ou deixar gravações parciais', async t => {
  const profile = await temporaryDirectory(t)
  const clock = fakeClock()
  const cache = updateCache(profile, clock)
  const options = github()
  const first = await check(options)
  cache.saveCheck({ ...first.cache, retryAt:clock.now() + 1000 })
  const reopened = updateCache(profile, clock)
  assert.deepEqual(reopened.check, JSON.parse(JSON.stringify({ ...first.cache, retryAt:clock.now() + 1000 })))
  assert.equal((await check({ ...options, clock, previous:reopened.check })).state, 'error')
  assert.deepEqual(options.requests.map(request => request.url), metadata)
  const files = await readdir(cache.directory)
  assert.deepEqual(files, ['check.json'])
  if (process.platform !== 'win32') {
    assert.equal((await stat(cache.directory)).mode & 0o777, 0o700)
    assert.equal((await stat(join(cache.directory, files[0]))).mode & 0o777, 0o600)
  }
})

test('o perfil conserva o pacote pronto para a oferta exata e descarta o parcial órfão', async t => {
  const profile = await temporaryDirectory(t)
  const cache = updateCache(profile)
  const signed = signedRelease()
  const offer = readOffer(signed, keys.publicKey, installed)
  const partial = cache.partialPath()
  await writeFile(partial, packages[0].file, { flag:'wx', mode:0o600 })
  cache.publish(partial, offer, signed)
  const orphan = cache.partialPath()
  await writeFile(orphan, 'incomplete')
  const reopened = updateCache(profile)
  assert.deepEqual(reopened.ready, { offerId:offer.offerId, signed })
  assert.equal(await readFile(reopened.packagePath(offer), 'utf8'), packages[0].file)
  await assert.rejects(readFile(orphan), { code:'ENOENT' })
  const other = readOffer(signed, keys.publicKey, { ...installed, platform:'win32' })
  await assert.rejects(readFile(reopened.packagePath(other)), { code:'ENOENT' })
  reopened.discard(offer)
  await assert.rejects(readFile(reopened.packagePath(offer)), { code:'ENOENT' })
  assert.equal(updateCache(profile).ready, undefined)
})

test('metadados malformados no perfil não impedem outra consulta nem autorizam o pacote', async t => {
  const profile = await temporaryDirectory(t)
  const { directory } = updateCache(profile)
  for (const signed of [null, {}, { signature:'abc', manifest:'abc', release:{ ...stable, assets:null } }]) {
    await writeFile(join(directory, 'check.json'), JSON.stringify({ signed, etag:[], retryAt:'9999999999999' }))
    await writeFile(join(directory, 'ready.json'), JSON.stringify({ signed, offerId:'a'.repeat(64) }))
    const reopened = updateCache(profile)
    assert.deepEqual(reopened.check, {})
    assert.equal(reopened.ready, undefined)
    const options = github()
    assert.equal((await check({ ...options, previous:reopened.check })).state, 'available')
    assert.deepEqual(options.requests.map(request => request.url), metadata)
  }
})

const payload = Buffer.from(packages[0].file)

async function transfer(t, options = {}) {
  const profile = await temporaryDirectory(t)
  const cache = updateCache(profile)
  const signed = signedRelease()
  const source = { publicKey:keys.publicKey, installed, transport:async () => new Response(payload), ...options }
  const offer = readOffer(signed, keys.publicKey, installed)
  const client = downloader({ ...source, cache })
  return { profile, cache, signed, source, offer, client, start:() => client.start(offer, signed) }
}

test('FETCH-02 dois cliques em Baixar transferem uma vez o arquivo da oferta', async t => {
  const sent = []
  const server = createServer((_req, res) => {
    sent.push(payload.length)
    res.end(payload)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const calls = []
  const transport = (url, init) => {
    calls.push(url)
    return fetch(`http://127.0.0.1:${server.address().port}`, init)
  }
  const { start, cache, offer } = await transfer(t, { transport })
  assert.deepEqual(calls, [])
  const [first, second] = await Promise.all([start(), start()])
  assert.deepEqual(calls, [assets + packages[0].file])
  assert.deepEqual(sent, [payload.length])
  assert.deepEqual(first, { state:'ready', path:cache.packagePath(offer) })
  assert.deepEqual(second, first)
  assert.deepEqual(await readFile(first.path), payload)
  if (process.platform !== 'win32') assert.equal((await stat(first.path)).mode & 0o777, 0o600)
})

function interruptedStream() {
  return new Response(new ReadableStream({ start(controller) { controller.enqueue(payload.subarray(0, 5)) } }))
}

test('FETCH-06 erro de rede, disco cheio e 60 s de inatividade permitem recomeçar de zero', async t => {
  for (const failure of ['network', 'space', 'timeout']) {
    const clock = fakeClock()
    const received = Promise.withResolvers()
    const events = []
    let fail = true
    const progress = (bytes, size) => {
      events.push([bytes, size])
      if (bytes === 5) received.resolve()
    }
    let transferSignal
    const transport = async (_url,{signal}) => {
      if (fail && failure === 'network') throw Error('offline')
      if (fail && failure === 'timeout') {
        transferSignal=signal
        clock.tick(21_000)
        return interruptedStream()
      }
      return new Response(payload)
    }
    const availableSpace = async () => fail && failure === 'space' ? payload.length - 1 : payload.length + 1
    const { start, cache } = await transfer(t, { transport, progress, clock, availableSpace })
    const pending = start()
    if (failure === 'timeout') {
      await received.promise
      clock.tick(59_999)
      assert.equal(transferSignal.aborted,false)
      assert.deepEqual(events, [[0, payload.length], [5, payload.length]])
      clock.tick(1)
      assert.equal(transferSignal.aborted,true)
    }
    assert.deepEqual(await pending, { state:'failed', reason:failure })
    assert.deepEqual(await readdir(cache.directory), [])
    fail = false
    events.length = 0
    const result = await start()
    assert.equal(result.state, 'ready')
    assert.deepEqual(events, [[0, payload.length], [payload.length, payload.length]])
    assert.deepEqual(await readFile(result.path), payload)
  }
})

test('FETCH-07 assinatura, versão, destino, tamanho ou SHA-256 divergentes impedem execução', async t => {
  const { start, offer, source, signed } = await transfer(t)
  const { path } = await start()
  assert.equal(await verifyPackage(path, offer, signed, source), true)
  for (const change of [{ version:'0.11.0' }, { tag:'v0.11.0' }, { platform:'win32' }, { arch:'arm64' },
    { size:offer.size+1 }, { sha256:'a'.repeat(64) }, { file:'other.deb' }, { offerId:'0'.repeat(64) }]) {
    assert.equal(await verifyPackage(path, { ...offer, ...change }, signed, source), false)
  }
  assert.equal(await verifyPackage(path, offer, { ...signed, signature:'invalid' }, source), false)
  assert.equal(await verifyPackage(path, offer, signed, { ...source, installed:{ ...installed, version:'0.11.0' } }), false)
  await writeFile(path, payload.subarray(1))
  assert.equal(await verifyPackage(path, offer, signed, source), false)
  await writeFile(path, Buffer.alloc(payload.length))
  assert.equal(await verifyPackage(path, offer, signed, source), false)
})

test('FETCH-08 a falha de integridade descarta o arquivo e exibe erro antes da nova tentativa', async t => {
  let count = 0
  const transport = async () => new Response(count++ === 0 ? Buffer.alloc(payload.length) : payload)
  const { start, cache } = await transfer(t, { transport })
  assert.deepEqual(await start(), { state:'failed', reason:'integrity' })
  assert.equal(cache.ready, undefined)
  assert.deepEqual(await readdir(cache.directory), [])
  assert.equal(count, 1)
  const retry = await start()
  assert.equal(retry.state, 'ready')
  assert.deepEqual(await readFile(retry.path), payload)
})

test('cancelar elimina o arquivo incompleto e interrompe a leitura', async t => {
  const received = Promise.withResolvers()
  let signal
  const transport = async (_url, init) => { signal = init.signal; return interruptedStream() }
  const progress = bytes => { if (bytes === 5) received.resolve() }
  const { client, start, cache } = await transfer(t, { transport, progress })
  const result = start()
  await received.promise
  const [partial] = await readdir(cache.directory)
  assert.match(partial, /\.part$/)
  assert.deepEqual(await readFile(join(cache.directory, partial)), payload.subarray(0, 5))
  client.cancel()
  assert.deepEqual(await result, { state:'cancelled' })
  assert.equal(signal.aborted, true)
  assert.deepEqual(await readdir(cache.directory), [])
})

test('truncamento, tamanho excessivo e Content-Length divergente não publicam nem excedem o limite', async t => {
  for (const response of [new Response(payload.subarray(1)), new Response(Buffer.concat([payload, Buffer.of(1)])),
    new Response(payload, { headers:{ 'content-length':'999999' } })]) {
    const events = []
    const { start, cache } = await transfer(t, { transport:async () => response, progress:bytes => events.push(bytes) })
    assert.deepEqual(await start(), { state:'failed', reason:'integrity' })
    assert.equal(events.every(n => n <= payload.length), true)
    assert.deepEqual(await readdir(cache.directory), [])
  }
})

test('o progresso soma os blocos recebidos e só publica o pacote completo', async t => {
  const opened = Promise.withResolvers()
  const progress = []
  const next = Promise.withResolvers()
  const transferOptions = {
    transport:async () => new Response(new ReadableStream({ start(controller) { opened.resolve(controller) } })),
    progress(bytes, size) { progress.push([bytes, size]); if (bytes === 3) next.resolve() },
  }
  const { start, cache } = await transfer(t, transferOptions)
  const pending = start()
  const stream = await opened.promise
  stream.enqueue(payload.subarray(0, 3))
  await next.promise
  assert.equal(cache.ready, undefined)
  stream.enqueue(payload.subarray(3))
  stream.close()
  assert.equal((await pending).state, 'ready')
  assert.deepEqual(progress, [[0, payload.length], [3, payload.length], [payload.length, payload.length]])
})

test('a reabertura confere outra vez o arquivo e remove um pacote trocado', async t => {
  const { start, profile, source, offer, signed } = await transfer(t)
  const { path } = await start()
  assert.deepEqual(await restorePackage(updateCache(profile), source), { path, offer, signed })
  await writeFile(path, Buffer.alloc(payload.length))
  assert.equal(await restorePackage(updateCache(profile), source), undefined)
  await assert.rejects(readFile(path), { code:'ENOENT' })
  assert.equal(updateCache(profile).ready, undefined)
})

test('o descarte após adulteração da assinatura local elimina o instalador da oferta', async t => {
  const { start, profile, cache, source } = await transfer(t)
  const { path } = await start()
  const { offerId, signed } = cache.ready
  await writeFile(join(cache.directory, 'ready.json'), JSON.stringify({ offerId, signed:{ ...signed, signature:'invalid' } }))
  assert.equal(await restorePackage(updateCache(profile), source), undefined)
  await assert.rejects(readFile(path), { code:'ENOENT' })
  assert.equal(updateCache(profile).ready, undefined)
})

async function gatewayFixture(t, overrides = {}) {
  const bundle = await build({ stdin:{ contents:`
    export { Gateway } from './apps/desktop/src/gateway.ts'
    export { LineClient } from './apps/service/src/client.ts'
  `, resolveDir:process.cwd() }, platform:'node', format:'esm', bundle:true, write:false })
  const { Gateway, LineClient } = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
  const clients = [], requests = []
  const replies = {
    'system.info':{ pid:101 }, 'events.read':{ events:[] },
    'updates.status':{ turns:1, terminals:2, otherClient:false },
    'updates.reserve':{ pid:101, reservation:'token' },
    'updates.cancel':{ cancelled:true }, 'updates.commit':{ stopping:true, pid:101 },
    ...overrides,
  }
  const gateway = new Gateway([{ id:'local', connect:async () => {
    const input = new PassThrough(), output = new PassThrough()
    const client = new LineClient(input, output)
    clients.push(client)
    output.on('data', data => {
      const request = JSON.parse(data.toString())
      requests.push({ connection:clients.length, action:request.action, payload:request.payload })
      input.write(JSON.stringify(success(request, replies[request.action] ?? {}))+'\n')
    })
    return client
  } }])
  t.after(() => gateway.dispose())
  return { gateway, clients, requests, info:() => gateway.request(command('system.info', { environmentId:'local' })) }
}

test('o IPC genérico não encaminha comandos de atualização do serviço', async t => {
  const { gateway, requests, clients } = await gatewayFixture(t)
  for (const action of ['updates.status','updates.reserve','updates.cancel','updates.commit']) {
    const result = await gateway.commandResult(command(action, { environmentId:'local' }, { reservation:'token' }))
    assert.equal(result.ok, false)
  }
  assert.deepEqual(requests, [])
  assert.equal(clients.length, 0)
})

test('a preparação fixa o cliente e só o cancelamento restaura os pedidos e as assinaturas', async t => {
  const { gateway, clients, requests, info } = await gatewayFixture(t)
  await info()
  assert.deepEqual(await gateway.updateStatus(), { turns:1, terminals:2, otherClient:false })
  const reservation = await gateway.reserveUpdate()
  assert.equal(reservation.pid, 101)
  const events = []
  const unsubscribe = gateway.subscribe('local', 0, update => events.push(update))
  t.after(unsubscribe)
  await assert.rejects(info())
  await assert.rejects(gateway.reserveUpdate())
  assert.deepEqual(events, [])
  await reservation.cancel()
  assert.equal((await info()).pid, 101)
  await t.waitFor(() => assert.equal(events[0]?.connected, true))
  assert.equal(clients.length, 1)
  assert.deepEqual(requests.map(item => item.action), ['system.info','updates.status','updates.reserve','updates.cancel','system.info','events.read'])
  assert.deepEqual(requests[3].payload, { reservation:'token' })
  await assert.rejects(reservation.commit())
})

test('a confirmação usa a reserva uma vez e não reconecta ao serviço antigo', async t => {
  const { gateway, clients, requests, info } = await gatewayFixture(t)
  await info()
  const reservation = await gateway.reserveUpdate()
  await reservation.commit()
  clients[0].close()
  await assert.rejects(reservation.commit())
  await assert.rejects(info())
  assert.deepEqual(requests.at(-1), { connection:1, action:'updates.commit', payload:{ reservation:'token' } })
  assert.equal(requests.length, 3)
  assert.equal(clients.length, 1)
})

test('perder o socket ou receber outra identidade aborta a preparação', async t => {
  for (const disconnect of [true, false]) {
    const { gateway, clients, info } = await gatewayFixture(t, { 'updates.commit':{ stopping:true, pid:102 } })
    await info()
    const held = await gateway.reserveUpdate()
    if (disconnect) clients[0].close()
    await assert.rejects(held.commit())
    assert.equal(clients.length, 1)
    await held.cancel()
    assert.equal((await info()).pid, 101)
    if (disconnect) assert.equal(clients.length, 2)
  }
})

function nextRelease() {
  const tag = 'v0.11.0'
  const installers = packages.map(item => {
    const file = item.file.replace('0.10.0', '0.11.0')
    return { ...item, file, size:file.length, sha256:sha256(file) }
  })
  const signed = signedRelease({ tag, packages:installers })
  signed.release.tag_name = tag
  signed.release.assets.splice(0, 4, ...installers.map(({file,size}) => ({ name:file, size })))
  return signed
}

async function controlled(t, options = {}) {
  const clock = fakeClock()
  const profile = options.profile ?? await temporaryDirectory(t)
  const cache = updateCache(profile, clock)
  const calls = [], installs = [], notes = []
  const remote = { signed:signedRelease(), package:() => new Response(payload) }
  const work = { turns:0, terminals:0, otherClient:false }
  const controller = updateController({
    installed, publicKey:keys.publicKey, cache, packaged:true, clock,
    transport:async url => {
      calls.push(url)
      const { signed } = remote
      if (url === latest) return Response.json(signed.release)
      if (url.endsWith('/mirai-update.json')) return new Response(Buffer.from(signed.manifest, 'base64'))
      if (url.endsWith('/mirai-update.sig')) return new Response(Buffer.from(signed.signature, 'base64'))
      if (url.endsWith('.deb')) return remote.package()
      throw Error('URL inesperada')
    },
    status:async () => ({ ...work }),
    prepare:async pkg => { installs.push(pkg) },
    openNotes:async url => { notes.push(url) },
    ...options,
  })
  t.after(controller.dispose)
  return { ...controller, calls, cache, clock, work, remote, notes, installs, profile }
}

async function withdrawOffer(t,change,expected) {
  const app=await controlled(t)
  await app.act('check')
  const {offerId}=app.snapshot().offer
  await app.act('download',offerId)
  assert.ok(app.snapshot().actions.includes('install'))
  change(app.remote.signed)
  await app.act('check')
  assert.equal(app.snapshot().checkState,expected)
  assert.equal(app.snapshot().offer,undefined)
  assert.equal(app.cache.ready,undefined)
  assert.deepEqual(app.snapshot().actions,['check'])
  await assert.rejects(app.act('install',offerId))
  assert.deepEqual(app.installs,[])
}

test('uma falha de gravação não mantém a autorização de uma oferta retirada',async t=>{
  const app=await controlled(t)
  await app.act('check')
  const {offerId}=app.snapshot().offer
  await app.act('download',offerId)
  app.cache.saveCheck=app.cache.discard=()=>{ throw Error('read only') }
  app.remote.signed.release.assets.shift()
  await app.act('check')
  assert.equal(app.snapshot().checkState,'unavailable')
  assert.deepEqual(app.snapshot().actions,['check'])
  await assert.rejects(app.act('install',offerId))
  assert.deepEqual(app.installs,[])
})

test('retirar a publicação durante a transferência impede que a resposta antiga libere a instalação',async t=>{
  for (const state of ['current','unavailable']) {
    const app=await controlled(t)
    await app.act('check')
    app.remote.package=interruptedStream
    const {offerId}=app.snapshot().offer
    const transfer=app.act('download',offerId)
    await t.waitFor(()=>assert.equal(app.snapshot().received,5))
    if (state==='current') app.remote.signed.release.tag_name='v0.8.0'
    else app.remote.signed.release.assets.shift()
    await app.act('check')
    assert.equal(app.snapshot().checkState,state)
    assert.equal(app.snapshot().offer,undefined)
    await transfer
    assert.equal(app.snapshot().downloadState,'idle')
    assert.deepEqual(app.snapshot().actions,['check'])
    assert.equal(app.cache.ready,undefined)
  }
})

test('falha transitória mantém o pacote, nova assinatura com conteúdo diferente na mesma tag exige baixar de novo',async t=>{
  const app=await controlled(t)
  await app.act('check')
  const {offerId}=app.snapshot().offer
  await app.act('download',offerId)
  app.remote.signed=undefined
  await app.act('check')
  assert.equal(app.snapshot().checkState,'error')
  assert.equal(app.snapshot().offer.offerId,offerId)
  assert.ok(app.snapshot().actions.includes('install'))
  app.remote.signed=signedRelease({packages:packages.toReversed()})
  await app.act('check')
  assert.notEqual(app.snapshot().offer.offerId,offerId)
  assert.ok(app.snapshot().actions.includes('download'))
  assert.ok(!app.snapshot().actions.includes('install'))
  await assert.rejects(app.act('install',offerId))
  assert.equal(app.cache.ready,undefined)
})

test('o prazo de 15 s da consulta de abertura independe do serviço ao restaurar o pacote',async t=>{
  const app=await controlled(t)
  await app.act('check')
  await app.act('download',app.snapshot().offer.offerId)
  app.dispose()
  const status=Promise.withResolvers()
  const reopened=await controlled(t,{profile:app.profile,status:()=>status.promise,transport:()=>new Promise(()=>{})})
  await t.waitFor(()=>assert.equal(reopened.snapshot().downloadState,'ready'))
  reopened.clock.tick(14_999)
  assert.equal(reopened.snapshot().checkState,'checking')
  reopened.clock.tick(1)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(reopened.snapshot().checkState,'error')
  assert.equal(reopened.snapshot().blockers.unknown,true)
  assert.ok(!reopened.snapshot().actions.includes('install'))
  status.resolve(app.work)
})

test('o controlador compartilha a consulta inicial, preserva o calendário e expõe só dados visuais', async t => {
  const { act, snapshot, clock, calls } = await controlled(t)
  assert.equal(snapshot().checkState, 'checking')
  await Promise.all([act('check'), act('check')])
  assert.deepEqual(calls, metadata)
  const state = snapshot()
  assert.deepEqual(state.offer, { offerId:readOffer(signedRelease(), keys.publicKey, installed).offerId,
    platform:'linux', arch:'x64', size:payload.length, version:'0.10.0' })
  assert.equal(state.installed, '0.9.0')
  assert.equal(state.checkState, 'available')
  assert.deepEqual(state.actions, ['check','notes','defer','download'])
  assert.doesNotMatch(JSON.stringify(state), /signed|manifest|sha256|\.deb|signature|path|publicKey|https:/)
  clock.tick(hour)
  await act('check')
  clock.tick(5 * hour)
  await t.waitFor(() => assert.equal(calls.length, 9))
  assert.deepEqual(calls, [...metadata, ...metadata, ...metadata])
})

test('adiar mantém as ações em Configurações, vence em 24 h e não oculta a próxima tag', async t => {
  const { act, snapshot, remote, clock, subscribe, notes } = await controlled(t)
  await act('check')
  const { offerId } = snapshot().offer
  await act('defer', offerId)
  assert.equal(snapshot().deferred, true)
  assert.ok(snapshot().actions.includes('download'))
  await act('notes', offerId)
  assert.deepEqual(notes, ['https://github.com/Wuerike/mirai/releases/tag/v0.10.0'])
  const events = []
  const off = subscribe(state => events.push(state))
  clock.tick(24 * hour)
  assert.equal(events.at(-1).deferred, false)
  await act('check')
  await act('defer', offerId)
  remote.signed = nextRelease()
  await act('check')
  assert.equal(snapshot().offer.version, '0.11.0')
  assert.equal(snapshot().deferred, false)
  assert.ok(events.every((event,i) => !i || event.revision > events[i-1].revision))
  off()
  const count = events.length
  await act('check')
  assert.equal(events.length, count)
})

test('ações fora de ordem, sem identidade ou da versão anterior não iniciam transferências', async t => {
  const { act, snapshot, calls, installs, notes } = await controlled(t)
  await act('check')
  const { offerId } = snapshot().offer
  for (const action of ['install','cancel','retry','/tmp/instalador','open','disable']) {
    await assert.rejects(act(action, offerId))
  }
  for (const action of ['download','defer','notes']) {
    await assert.rejects(act(action))
    await assert.rejects(act(action, 'stale'))
  }
  assert.deepEqual(calls, metadata)
  assert.deepEqual(installs, [])
  assert.deepEqual(notes, [])
  assert.equal(snapshot().deferred, false)
})

test('o controlador agrupa progresso rápido e preserva uma única transferência durante a consulta', async t => {
  const { act, snapshot, calls, remote, subscribe, installs } = await controlled(t)
  await act('check')
  const { offerId } = snapshot().offer
  const events = []
  subscribe(state => events.push(state))
  const stream = Promise.withResolvers()
  remote.package = () => new Response(new ReadableStream({ start(c) { stream.resolve(c) } }))
  const first = act('download', offerId), second = act('download', offerId)
  const writer = await stream.promise
  writer.enqueue(payload.subarray(0, 2))
  await t.waitFor(() => assert.equal(snapshot().received, 2))
  remote.signed = nextRelease()
  await act('check')
  assert.equal(snapshot().offer.offerId, offerId)
  for (let i = 2; i < payload.length; i++) writer.enqueue(payload.subarray(i, i+1))
  writer.close()
  await Promise.all([first,second])
  assert.equal(calls.filter(url => url.endsWith('.deb')).length, 1)
  assert.ok(events.filter(state => state.downloadState === 'downloading').length <= 5)
  assert.ok(events.some(state => state.downloadState === 'verifying' && state.received === payload.length))
  assert.equal(snapshot().downloadState, 'ready')
  assert.equal(snapshot().offer.offerId, offerId)
  assert.deepEqual(installs, [])
  assert.doesNotMatch(JSON.stringify(events), /\.deb|\.part|signature|sha256|https:/)
})

test('cancelar restaura a oferta e outra tentativa descarta o erro de transferência', async t => {
  const { act, snapshot, cache, remote } = await controlled(t)
  await act('check')
  const { offerId } = snapshot().offer
  remote.package = interruptedStream
  const first = act('download', offerId)
  await t.waitFor(() => assert.equal(snapshot().received, 5))
  await act('cancel', offerId)
  await first
  assert.equal(snapshot().downloadState, 'idle')
  assert.equal(snapshot().received, 0)
  assert.ok(snapshot().actions.includes('download'))
  assert.equal((await readdir(cache.directory)).some(name => name.endsWith('.part')), false)
  remote.package = () => new Response('corrompido')
  await act('download', offerId)
  assert.equal(snapshot().failure, 'integrity')
  assert.ok(snapshot().actions.includes('retry'))
  remote.package = () => new Response(payload)
  await act('retry', offerId)
  assert.equal(snapshot().downloadState, 'ready')
  assert.equal(snapshot().failure, undefined)
})

test('SAFE-02 o pacote verificado bloqueado sobrevive à reabertura para a mesma oferta', async t => {
  const app = await controlled(t)
  app.work.turns = 1
  await app.act('check')
  const { offerId } = app.snapshot().offer
  await app.act('download', offerId)
  assert.equal(app.snapshot().blockers.turns, 1)
  assert.ok(!app.snapshot().actions.includes('install'))
  await assert.rejects(app.act('install', offerId))
  app.dispose()
  const reopened = await controlled(t, { profile:app.profile })
  reopened.work.terminals = 2
  await reopened.act('check')
  assert.equal(reopened.snapshot().downloadState, 'ready')
  assert.equal(reopened.snapshot().offer.offerId, offerId)
  assert.equal(reopened.snapshot().blockers.terminals, 2)
  assert.ok(!reopened.snapshot().actions.includes('install'))
  reopened.work.terminals = 0
  reopened.clock.tick(1000)
  await t.waitFor(() => assert.ok(reopened.snapshot().actions.includes('install')))
  assert.deepEqual(reopened.calls, metadata)
  assert.deepEqual([...app.installs, ...reopened.installs], [])
  assert.deepEqual(await readFile(app.cache.packagePath(readOffer(signedRelease(), keys.publicKey, installed))), payload)
})

test('a falta de serviço preserva os detalhes e bloqueia só a instalação', async t => {
  const { act, snapshot } = await controlled(t, { status:async () => { throw Error('offline') } })
  await act('check')
  const { offerId } = snapshot().offer
  await act('download', offerId)
  assert.equal(snapshot().blockers.unknown, true)
  assert.equal(snapshot().downloadState, 'ready')
  assert.ok(snapshot().actions.includes('notes'))
  assert.ok(snapshot().actions.includes('check'))
  await assert.rejects(act('install', offerId))
})

test('APPLY-01 repetição e nova oferta não trocam nem duplicam a instalação confirmada', async t => {
  const gate = Promise.withResolvers(), preparations = []
  const { act, snapshot, remote, cache } = await controlled(t, {
    prepare:async pkg => { preparations.push(pkg); await gate.promise },
  })
  await act('check')
  const { offerId } = snapshot().offer
  await act('download', offerId)
  const before = readOffer(remote.signed, keys.publicKey, installed)
  const first = act('install', offerId), second = act('install', offerId)
  await t.waitFor(() => assert.equal(preparations.length, 1))
  remote.signed = nextRelease()
  await act('check')
  assert.equal(snapshot().preparing, true)
  assert.equal(snapshot().offer.offerId, offerId)
  assert.ok(!snapshot().actions.includes('install'))
  gate.resolve()
  await Promise.all([first,second])
  assert.deepEqual(preparations, [{ path:cache.packagePath(before), offer:before, signed:signedRelease() }])
})

test('a troca do pacote pronto antes da confirmação impede preparar a saída', async t => {
  const { act, snapshot, cache, installs } = await controlled(t)
  await act('check')
  const { offerId } = snapshot().offer
  await act('download', offerId)
  await writeFile(cache.packagePath(readOffer(signedRelease(), keys.publicKey, installed)), Buffer.alloc(payload.length))
  await act('install', offerId)
  assert.equal(snapshot().failure, 'integrity')
  assert.deepEqual(installs, [])
  assert.equal(cache.ready, undefined)
})


test('uma resposta de impedimentos antiga não reabilita a instalação', async t => {
  const previous = Promise.withResolvers()
  let polls = 0
  const { act, snapshot, refreshBlockers } = await controlled(t, {
    status:async () => ++polls === 2 ? previous.promise : { turns:2, terminals:1, otherClient:false, project:'private' },
  })
  await act('check')
  await act('download', snapshot().offer.offerId)
  const pending = refreshBlockers()
  await refreshBlockers()
  previous.resolve({ turns:0, terminals:0, otherClient:false })
  await pending
  assert.deepEqual(snapshot().blockers, { turns:2, terminals:1, otherClient:false, unknown:false })
  assert.ok(!snapshot().actions.includes('install'))
})

test('a interface recebe só versão e resultado da tentativa', async t => {
  const attempt = { version:'0.10.0', result:'denied', path:'/tmp/private', token:'secret', pid:122 }
  const { snapshot, act } = await controlled(t, { attempt })
  await act('check')
  assert.deepEqual(snapshot().attempt, { version:'0.10.0', result:'denied' })
  assert.deepEqual(snapshot().actions, ['check','notes','retry'])
})

function exitFixture(flushes) {
  const order = []
  const windows = flushes.map((flush,i) => ({
    enabled:true, isEnabled(){return this.enabled}, isDestroyed:() => false,
    setEnabled(on){this.enabled = on},
    webContents:{
      getURL:() => 'file:///mirai',
      executeJavaScript:code => runInNewContext(code, { window:{ miraiFlushEdits:async strict => {
        assert.ok(windows.every(window => !window.enabled))
        await flush(strict)
        order.push('save'+i)
      } } }),
    },
  }))
  const options = {
    windows:() => windows, origin:'file:///mirai',
    reserve:async () => {
      order.push('reserve')
      return { pid:215, commit:async () => {order.push('commit')}, cancel:async () => {order.push('cancel')} }
    },
    launch:async pid => {
      order.push('launch '+pid)
      return { authorize:async () => {order.push('authorize')}, cancel:async () => {order.push('abort')} }
    },
    quit:() => {order.push('exit')},
  }
  return { options, order, windows }
}

async function editorRuntime(index) {
  const result = await build({
    stdin:{ resolveDir:process.cwd(), contents:`
      export { Store } from './apps/service/src/storage/database.ts'
      export { fileDraft } from './apps/service/src/files/drafts.ts'
      export { workspaceTabs } from './apps/service/src/workspaces/tabs.ts'
      export { writeDraft } from './apps/ui/src/files/editorDrafts.ts'
      export { useTabStrips } from './apps/ui/src/tabs/useTabStrips.ts'
      export const page=window
    ` },
    banner:{js:'const window = { index:'+index+' }'},
    plugins:[{ name:'hooks', setup(builder) {
      builder.onResolve({filter:/^react$/}, () => ({path:'react',namespace:'hooks'}))
      builder.onLoad({filter:/.*/,namespace:'hooks'}, () => ({
        contents:'export const createContext=value=>({value}),useContext=context=>context.value,useCallback=fn=>fn,useState=value=>[value,()=>{}],useRef=current=>({current}),useLayoutEffect=()=>{},useSyncExternalStore=()=>{}'
      }))
    } }],
    alias: { 'jsonc-parser': 'jsonc-parser/lib/esm/main.js' },
    platform:'node', format:'esm', bundle:true, write:false,
  })
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
}

test('SAFE-06 todas as janelas guardam abas e rascunhos antes de parar sem gravar o arquivo original', async t => {
  let db
  t.after(() => db?.close())
  const dir = await temporaryDirectory(t)
  const editors = await Promise.all([editorRuntime(1),editorRuntime(2)])
  const { Store, workspaceTabs, fileDraft } = editors[0]
  db = new Store(join(dir,'profile.sqlite'), 'local')
  db.sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,path TEXT,ready INTEGER)')
  const files = [], pending = []
  const barrier = Promise.withResolvers()
  for (const { page, useTabStrips, writeDraft } of editors) {
    const target = { environmentId:'local', workspaceId:String(page.index) }
    const path = 'arquivo-'+page.index+'.txt'
    db.sql.prepare('INSERT INTO workspaces VALUES(?,?,1)').run(target.workspaceId, dir)
    await writeFile(join(dir,path), 'original')
    const file = { kind:'file', target, path }
    const {revision,base} = await fileDraft(db, command('draft.read', target, { path }))
    page.mirai = { command:async request => {
      await barrier.promise
      return request.action.startsWith('tabs.') ? workspaceTabs(db,request) : fileDraft(db,request)
    } }
    pending.push(useTabStrips().update(target,{ open:file }))
    const version = {revision,base}
    pending.push(writeDraft(file, 'intermediário', version), writeDraft(file, 'último '+page.index, version))
    files.push(file)
  }
  const { options, order, windows } = exitFixture(editors.map(({page}) => strict => page.miraiFlushEdits(strict)))
  const reserve = options.reserve
  options.reserve = async () => {
    for (const { target, path } of files) {
      assert.deepEqual(workspaceTabs(db, command('tabs.read',target)).tabs,[{kind:'file',target,path}])
      const draft = await fileDraft(db, command('draft.read',target,{path}))
      assert.equal(draft.content,'último '+target.workspaceId)
      assert.equal(draft.dirty,true)
      assert.equal(await readFile(join(dir,path),'utf8'),'original')
    }
    return reserve()
  }
  const finished = prepareInstall(options)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(order, [])
  barrier.resolve()
  await Promise.all(pending)
  assert.equal(await finished, undefined)
  assert.deepEqual(order.slice(0,2).sort(), ['save0','save1'])
  assert.deepEqual(order.slice(2), ['reserve','launch 215','commit','authorize','exit'])
  assert.ok(windows.every(window => !window.enabled))
})

test('SAFE-07 falha de persistência exibe erro e mantém a janela aberta sem instalar', async t => {
  for (const failure of ['draft','tabs']) {
    const { page, useTabStrips, writeDraft } = await editorRuntime(failure === 'draft' ? 3 : 4)
    const file = { kind:'file', target:{ environmentId:'local', workspaceId:'one' }, path:'arquivo' }
    page.mirai = { command:async req => {
      if (req.action === 'tabs.read') return { revision:0, tabs:[], selected:null }
      throw Error('disk full')
    } }
    const { options, order, windows } = exitFixture([async () => {}, async strict => {
      if (failure === 'draft') void writeDraft(file, 'pendente', { revision:0, base:'original' }).catch(() => {})
      else void useTabStrips().update(file.target,{ open:file })
      await page.miraiFlushEdits(strict)
    }])
    const { act, snapshot } = await controlled(t, { prepare:() => prepareInstall(options) })
    await act('check')
    const { offerId } = snapshot().offer
    await act('download', offerId)
    await act('install', offerId)
    assert.equal(snapshot().prepareError, 'save')
    assert.equal(snapshot().downloadState, 'ready')
    assert.equal(snapshot().preparing, false)
    assert.deepEqual(order, ['save0'])
    assert.ok(windows.every(window => window.enabled))
  }
})

test('reserva recusada ou auxiliar indisponível restaura todas as janelas', async () => {
  for (const fail of ['reserve','launch']) {
    const { options, windows, order } = exitFixture([async()=>{},async()=>{}])
    options[fail] = async () => { throw Error('indisponível') }
    assert.equal(await prepareInstall(options), fail === 'reserve' ? 'service' : 'helper')
    assert.deepEqual(order.slice(2),fail === 'reserve' ? [] : ['reserve','cancel'])
    assert.ok(windows.every(window => window.enabled))
  }
})

test('uma parada rejeitada aborta o auxiliar antes de autorizar o instalador', async () => {
  const { options, windows, order } = exitFixture([async()=>{}])
  const reserve = options.reserve
  options.reserve = async () => ({ ...await reserve(), commit:async () => {throw Error('nova atividade')} })
  assert.equal(await prepareInstall(options), 'service')
  assert.deepEqual(order, ['save0','reserve','launch 215','abort','cancel'])
  assert.equal(windows[0].enabled, true)
})

test('falha da autorização privada após a parada permite reconectar ao serviço', async t => {
  const { gateway, info, clients } = await gatewayFixture(t)
  await info()
  const { options, windows, order } = exitFixture([async()=>{}])
  options.reserve = () => gateway.reserveUpdate()
  options.launch = async () => ({ authorize:async () => {throw Error('IPC indisponível')}, cancel:async () => {order.push('abort')} })
  assert.equal(await prepareInstall(options), 'helper')
  assert.deepEqual(order, ['save0','abort'])
  assert.equal(windows[0].enabled, true)
  assert.equal((await info()).pid, 101)
  assert.equal(clients.length, 2)
})

test('janela de origem inesperada ou aberta durante a preparação impede a saída', async () => {
  const first = exitFixture([async()=>{}])
  first.windows[0].webContents.getURL = () => 'file:///outra'
  assert.equal(await prepareInstall(first.options), 'save')
  assert.deepEqual(first.order, [])
  const { options, windows, order } = exitFixture([async()=>{}])
  const launch = options.launch
  options.launch = pid => {
    windows.push(...exitFixture([async()=>{}]).windows)
    return launch(pid)
  }
  assert.equal(await prepareInstall(options), 'save')
  assert.deepEqual(order, ['save0','reserve','launch 215','abort','cancel'])
  assert.ok(windows.every(window => window.enabled))
})

const serviceInfo = { environmentId:'local', apiRevision:SERVICE_API_REVISION, build:'123456789abcdef0', pid:214 }
const updated = { ...installed, version:'0.10.0' }
async function attempted(t, result = 'success') {
  const { cache, profile, source, offer, signed, start } = await transfer(t)
  const { path } = await start()
  const attempts = updateAttempts(cache,source)
  const pkg = { path, offer, signed }
  const { id } = attempts.begin(pkg)
  if (result !== 'interrupted') {
    attempts.shutdown(id)
    attempts.claim(id)
    attempts.installing(id)
    attempts.reopen(id,result)
  }
  const confirm = (service = serviceInfo, current = updated, attemptId = id) =>
    updateAttempts(updateCache(profile),{ ...source, installed:current }).reconcile({
      id:attemptId, service, expectedBuild:serviceInfo.build,
    })
  return { attempts, cache, source, profile, path, id, pkg, confirm }
}

test('APPLY-09 o sucesso elimina cache do pacote e tentativa pendente', async t => {
  const { attempts, cache, path, id, confirm, pkg } = await attempted(t)
  assert.deepEqual(await readFile(path),payload)
  assert.deepEqual(attempts.pending(), {
    id, from:'0.9.0', to:'0.10.0', platform:'linux', arch:'x64', offerId:pkg.offer.offerId,
    step:'reopen', result:'success',
  })
  assert.deepEqual(confirm(),{version:'0.10.0',result:'success'})
  assert.equal(attempts.pending(),undefined)
  await assert.rejects(readFile(path), { code:'ENOENT' })
  assert.deepEqual((await readdir(cache.directory)).sort(),['history.json'])
  assert.deepEqual(cache.history.map(({step,result})=>[step,result]), [
    ['prepare','started'],['shutdown','started'],['verify','started'],['install','started'],['reopen','success'],['confirm','success'],
  ])
  assert.ok(cache.history.every(row=>row.from==='0.9.0' && row.to==='0.10.0' &&
    Number.isSafeInteger(row.at) && Object.keys(row).length===5))
  assert.equal(confirm(), undefined)
})

test('a tentativa exige ID, perfil e pacote certos e cada etapa só avança uma vez', async t => {
  const { attempts, cache, path, pkg, id, source } = await attempted(t,'interrupted')
  assert.match(id,/^[0-9a-f-]{36}$/)
  assert.throws(() => attempts.begin(pkg))
  assert.throws(() => attempts.shutdown('outro'))
  assert.throws(() => attempts.claim(id))
  const copied = updateCache(await temporaryDirectory(t))
  const data = await readFile(join(cache.directory,'attempt.json'))
  assert.doesNotMatch(data.toString(),/\.deb|token|password|workspace|signature|manifest|conversation/)
  await writeFile(join(copied.directory,'attempt.json'),data)
  assert.equal(updateAttempts(copied,source).pending(),undefined)
  attempts.shutdown(id)
  assert.throws(() => attempts.shutdown(id))
  const helper = updateAttempts(cache,source)
  helper.claim(id)
  assert.throws(() => attempts.claim(id))
  helper.installing(id)
  assert.throws(() => attempts.installing(id))
  assert.deepEqual(await readFile(path),payload)
})

test('uma tentativa interrompida não autoriza repetição automática e conserva o pacote', async t => {
  const { profile, cache, attempts, id, confirm, path } = await attempted(t,'interrupted')
  const attempt = confirm(serviceInfo,installed)
  assert.deepEqual(attempt,{version:'0.10.0',result:'interrupted'})
  assert.throws(() => attempts.shutdown(id))
  const { act, snapshot, installs } = await controlled(t,{profile,attempt})
  await act('check')
  assert.deepEqual(installs,[])
  assert.deepEqual(snapshot().attempt,attempt)
  assert.ok(!snapshot().actions.includes('install'))
  assert.deepEqual(await readFile(path),payload)
  assert.equal(cache.history.at(-1).result,'interrupted')
})

test('uma recusa ou falha do instalador prevalece sobre a versão em execução', async t => {
  for (const result of ['denied','failed','restart-required']) {
    const { attempts, path, confirm } = await attempted(t,result)
    assert.deepEqual(confirm(),{version:'0.10.0',result})
    assert.equal(attempts.pending().result,result)
    assert.deepEqual(await readFile(path),payload)
  }
})

test('a confirmação exige o perfil, a identidade da tentativa, a versão e o serviço correspondentes', async t => {
  const { attempts, path, confirm } = await attempted(t)
  assert.deepEqual(confirm(serviceInfo,updated,'outro'),{version:'0.10.0',result:'mismatch'})
  assert.deepEqual(confirm(serviceInfo,installed),{version:'0.10.0',result:'mismatch'})
  assert.deepEqual(confirm(serviceInfo,{ ...updated,arch:'arm64' }),{version:'0.10.0',result:'mismatch'})
  assert.deepEqual(confirm(null),{version:'0.10.0',result:'unavailable'})
  for (const change of [{environmentId:'outro'},{apiRevision:0},{build:'outra distribuição'},{pid:0}]) {
    assert.deepEqual(confirm({ ...serviceInfo,...change }),{version:'0.10.0',result:'mismatch'})
  }
  assert.equal(attempts.pending().step,'reopen')
  assert.deepEqual(await readFile(path),payload)
})

test('RECOVER-03 nova tentativa revalida a oferta e retorna ao download ou à confirmação', async t => {
  for (const invalid of [false,true]) {
    const { profile, confirm, path } = await attempted(t,'denied')
    const attempt = confirm(serviceInfo,installed)
    const { act, snapshot, calls, installs } = await controlled(t,{profile,attempt})
    await act('check')
    const { offerId } = snapshot().offer
    if (invalid) await writeFile(path,Buffer.alloc(payload.length))
    await act('retry',offerId)
    assert.deepEqual(calls,[...metadata,...metadata])
    assert.equal(snapshot().attempt,undefined)
    assert.equal(snapshot().downloadState,invalid ? 'idle' : 'ready')
    assert.ok(snapshot().actions.includes(invalid ? 'download' : 'install'))
    assert.equal(snapshot().offer.offerId,offerId)
    assert.deepEqual(installs,[])
    if (invalid) await assert.rejects(readFile(path),{code:'ENOENT'})
  }
})

test('nova tentativa confirma o serviço que voltou quando a versão de destino já está instalada', async t => {
  const { profile, confirm, attempts, path } = await attempted(t)
  const attempt = confirm(null)
  const { act, snapshot, calls, installs } = await controlled(t,{
    installed:updated,profile,attempt,reconfirm:async () => confirm(),
  })
  await act('check')
  assert.equal(snapshot().checkState,'current')
  assert.equal(snapshot().attempt.result,'unavailable')
  await act('retry')
  assert.deepEqual(calls,[latest,latest])
  assert.deepEqual(snapshot().attempt,{version:'0.10.0',result:'success'})
  assert.deepEqual(snapshot().actions,['check'])
  assert.equal(attempts.pending(),undefined)
  await assert.rejects(readFile(path),{code:'ENOENT'})
  assert.deepEqual(installs,[])
})

test('o registro rejeita a troca de caminho, oferta, assinatura ou destino antes de abrir a tentativa', async t => {
  const { cache, source, signed, offer, start } = await transfer(t)
  const { path } = await start()
  const attempts = updateAttempts(cache,source)
  for (const replacement of [
    {path:join(cache.directory,'outro.deb')},
    {offer:{...offer,offerId:'a'.repeat(64)}},
    {offer:{...offer,arch:'arm64'}},
    {signed:{...signed,signature:'invalid'}},
  ]) {
    assert.throws(() => attempts.begin({ offer, signed, path, ...replacement }))
    assert.equal(attempts.pending(), undefined)
  }
  assert.deepEqual(cache.history, [])
  assert.deepEqual(await readFile(path),payload)
})

test('registro local com versão, ID ou etapa malformados não confirma a abertura', async t => {
  const { cache, path, confirm } = await attempted(t)
  const record = cache.attempt
  for (const changes of [{to:['0.10.0']},{from:'00.9.0'},{id:'-'.repeat(36)},{step:'extra'},{result:'done'}]) {
    cache.saveAttempt({ ...record,...changes })
    assert.equal(confirm(),undefined)
    assert.deepEqual(await readFile(path),payload)
  }
})

import { spawn } from 'node:child_process'
import { profileLock, runHelper } from '../src/updates/helper.ts'

async function supervisor(t) {
  const state = await attempted(t,'interrupted')
  const { attempts, id, pkg, source, profile } = state
  const session = { id, profile, executable:join(profile,'Mirai'), desktopPid:100, servicePid:101,
    offerId:pkg.offer.offerId, version:pkg.offer.version }
  const applied = [], openings = []
  const options = {
    session, source, alive:() => false,
    authorize:async () => { attempts.shutdown(id); return id },
    install:async selected => { applied.push(selected); return 'success' },
    reopen:async request => { openings.push(request) },
  }
  return { ...state, options, applied, openings }
}

test('SAFE-08 a substituição aguarda a saída comprovada do serviço e do desktop', async t => {
  for (const first of ['servicePid','desktopPid']) {
    const { options, applied, openings, attempts, pkg, id, profile } = await supervisor(t)
    const children = {}
    for (const name of ['servicePid','desktopPid']) {
      const child = spawn(process.execPath,['-e','process.stdin.resume()'],{stdio:['pipe','ignore','ignore']})
      t.after(() => { if (child.exitCode === null) child.kill() })
      await once(child,'spawn')
      options.session[name] = child.pid
      children[name] = child
    }
    const run = runHelper({ ...options, alive:undefined })
    const last = first === 'servicePid' ? 'desktopPid' : 'servicePid'
    children[first].stdin.end()
    await once(children[first],'exit')
    await new Promise(resolve => setTimeout(resolve,180))
    assert.equal(attempts.pending().step,'shutdown')
    assert.deepEqual(applied,[])
    assert.deepEqual(openings,[])
    children[last].stdin.end()
    await run
    assert.deepEqual(applied,[pkg])
    assert.deepEqual(openings,[{ id, profile, executable:options.session.executable }])
    assert.equal(attempts.pending().result,'success')
  }
})

test('perder o canal privado ou receber liberação de outra tentativa não instala nem reabre', async t => {
  for (const authorize of [async () => 'outro',async () => undefined,async () => { throw Error('disconnect') }]) {
    const { options, attempts, id, applied, openings } = await supervisor(t)
    attempts.shutdown(id)
    await runHelper({ ...options, authorize })
    assert.deepEqual(applied,[])
    assert.deepEqual(openings,[])
    assert.equal(attempts.pending().result,'interrupted')
  }
})

test('um segundo auxiliar não altera arquivos em uso, repete a instalação nem deixa travas órfãs', async t => {
  const { options, profile, cache, applied, pkg, openings } = await supervisor(t)
  const grant = Promise.withResolvers()
  const first = runHelper({ ...options, authorize:async () => { await grant.promise; return options.authorize() } })
  const partial = cache.partialPath()
  await writeFile(partial,'active')
  assert.throws(() => profileLock(profile,'helper'))
  await assert.rejects(runHelper(options))
  assert.equal(await readFile(partial,'utf8'),'active')
  grant.resolve()
  await first
  await assert.rejects(runHelper({ ...options, authorize:async () => options.session.id }))
  assert.deepEqual(applied,[pkg])
  assert.equal(openings.length,1)
  profileLock(profile,'helper')()
})

test('o auxiliar detecta adulteração depois da autorização e volta sem executar o arquivo', async t => {
  for (const change of ['bytes','signature','identity']) {
    const { options, attempts, path, cache, applied, openings } = await supervisor(t)
    const authorize = async () => {
      const id = await options.authorize()
      if (change === 'bytes') await writeFile(path, Buffer.alloc(payload.length))
      if (change === 'signature') await writeFile(join(cache.directory,'ready.json'),
        JSON.stringify({ ...cache.ready, signed:{ ...cache.ready.signed, signature:'invalid' } }))
      if (change === 'identity') cache.saveAttempt({ ...cache.attempt, to:'0.11.0' })
      return id
    }
    await runHelper({ ...options, authorize })
    assert.deepEqual(applied,[])
    assert.equal(openings.length,1)
    assert.equal(attempts.pending().result,'failed')
    if (change !== 'identity') await assert.rejects(readFile(path),{ code:'ENOENT' })
  }
})

test('RECOVER-01 recusa ou falha após saída tenta reabrir a instalação utilizável uma vez', async t => {
  for (const result of ['denied','failed','restart-required','exception']) {
    const { options, attempts, id, profile, openings } = await supervisor(t)
    await runHelper({ ...options, install:async () => {
      if (result === 'exception') throw Error('failure')
      return result
    } })
    assert.deepEqual(openings,[{ id, profile, executable:options.session.executable }])
    assert.equal(attempts.pending().step,'reopen')
    assert.equal(attempts.pending().result,result === 'exception' ? 'failed' : result)
  }
})

test('um PID vivo no prazo final impede qualquer mudança da instalação', async t => {
  const { options, attempts, applied, openings } = await supervisor(t)
  const now = Date.now()
  await runHelper({ ...options, alive:pid => pid === options.session.servicePid,
    now:(() => { let elapsed = 0; return () => { elapsed += 60_000; return now + elapsed } })() })
  assert.deepEqual(applied,[])
  assert.deepEqual(openings,[])
  assert.equal(attempts.pending().result,'timeout')
})

import { recoveryDialog } from '../src/updates/recovery.ts'

test('RECOVER-04 falha de lançamento ou 60 s sem resposta oferecem externamente o pacote correto', async t => {
  for (const reason of ['failed','timeout']) {
    const { options, attempts, openings } = await supervisor(t)
    const prompts = [], started = Promise.withResolvers()
    const clock = fakeClock()
    const run = runHelper({ ...options, source:{ ...options.source, clock },
      reopen:async (request,signal) => {
        openings.push(request)
        started.resolve(signal)
        if (reason === 'failed') throw Error('launch failed')
        await new Promise(() => {})
      },
      recover:async () => recoveryDialog(updated,'pt-BR',async (file,args) => { prompts.push([file,args]); return 1 }),
    })
    const signal=await started.promise
    if (reason === 'timeout') {
      clock.tick(59_999)
      assert.equal(signal.aborted,false)
      assert.deepEqual(prompts,[])
      clock.tick(1)
      assert.equal(signal.aborted,true)
    }
    await run
    assert.equal(openings.length,1)
    assert.equal(prompts.length,1)
    assert.equal(prompts[0][0],'/usr/bin/zenity')
    assert.match(prompts[0][1].join(' '),/Mirai-0\.10\.0-linux-x64\.deb/)
    assert.ok(prompts[0][1].includes('--ok-label=Abrir página da versão'))
    assert.equal(attempts.pending().result,reason)
  }
})

test('RECOVER-05 a recuperação abre no navegador a página oficial da versão', async () => {
  for (const target of packages) {
    const calls = []
    await recoveryDialog({ ...target, version:'0.10.0', url:'https://example.invalid/' },'en',
      async (file,args) => { calls.push({ file,args }); return 0 })
    assert.equal(calls.length,2)
    assert.ok(calls[0].args.join(' ').includes(target.file))
    assert.ok(calls[0].args.join(' ').includes('Open release page'))
    assert.equal(calls[1].args.at(-1),'https://github.com/Wuerike/mirai/releases/tag/v0.10.0')
    assert.doesNotMatch(JSON.stringify(calls),/example.invalid/)
  }
  for (const version of ['../other','1.0.0?query','1.0.0&cmd']) {
    const calls = []
    await assert.rejects(recoveryDialog({ ...installed,version },'pt-BR',async file => calls.push(file)))
    assert.deepEqual(calls,[])
  }
})

test('a confirmação de abertura antes do limite cancela a recuperação e o serviço preso não duplica o desktop', async t => {
  for (const stuck of ['none','servicePid','desktopPid']) {
    const { options, openings } = await supervisor(t)
    const clock = fakeClock(), prompts = []
    await runHelper({ ...options, source:{ ...options.source, clock }, alive:pid => pid === options.session[stuck],
      now:() => { clock.tick(60_000); return clock.now() }, recover:async () => prompts.push(stuck) })
    clock.tick(60_000)
    assert.deepEqual(prompts,stuck === 'servicePid' ? ['servicePid'] : [])
    assert.equal(openings.length,stuck === 'none' ? 1 : 0)
  }
})

import { installWindows } from '../src/updates/windows.ts'

async function targetPackage(t, platform, arch='x64') {
  const cache = updateCache(await temporaryDirectory(t))
  const signed = signedRelease(), source = { publicKey:keys.publicKey, installed:{ ...installed,platform,arch } }
  const offer = readOffer(signed, keys.publicKey, source.installed)
  const path = cache.packagePath(offer)
  await writeFile(path,offer.file)
  return { pkg:{ path, signed, offer },source }
}

const windowsApp = 'C:\\Users\\Ana Dias\\AppData\\Local\\Programs\\Mirai\\Mirai.exe'
test('o Inno Setup usa a pasta de origem sem encerrar outros programas, elevar ou reiniciar o Windows', async t => {
  const { pkg, source } = await targetPackage(t,'win32')
  const calls = []
  assert.equal(await installWindows(windowsApp,pkg,source,async (file,args) => {
    calls.push({ file,args, bytes:await readFile(file,'utf8') })
    return 0
  }),'success')
  assert.equal(calls.length,1)
  assert.equal(calls[0].bytes,'Mirai-0.10.0-windows-x64.exe')
  assert.match(calls[0].file,/\.exe$/)
  assert.deepEqual(calls[0].args.sort(),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/RESTARTEXITCODE=3010',
    '/NOCLOSEAPPLICATIONS','/NORESTARTAPPLICATIONS','/CURRENTUSER','/DIR=C:\\Users\\Ana Dias\\AppData\\Local\\Programs\\Mirai'].sort())
  const recipe = await readFile('apps/desktop/packaging/installers/windows.iss','utf8')
  assert.match(recipe,/^PrivilegesRequired=lowest$/m)
})

test('o código de reinício pendente difere de cancelamento e falhas do Inno Setup', async t => {
  const { pkg, source } = await targetPackage(t,'win32')
  for (const [code,result] of [[3010,'restart-required'],[2,'denied'],[5,'denied'],[4,'failed'],[8,'failed'],[-1,'failed']]) {
    assert.equal(await installWindows(windowsApp,pkg,source,async () => code),result)
  }
})

test('o instalador do Windows recusa caminho relativo, outro destino ou arquivo trocado', async t => {
  const { pkg, source } = await targetPackage(t,'win32')
  const calls = [], run = async file => { calls.push(file); return 0 }
  for (const path of ['Mirai.exe','C:\\Users\\Ana\\Outro.exe']) {
    assert.equal(await installWindows(path,pkg,source,run),'failed')
  }
  const linux = await targetPackage(t,'linux')
  assert.equal(await installWindows(windowsApp,linux.pkg,linux.source,run),'failed')
  await writeFile(pkg.path,'other')
  assert.equal(await installWindows(windowsApp,pkg,source,run),'failed')
  assert.deepEqual(calls,[])
})

import { installLinux, applyDeb } from '../packaging/installers/linux-update.mjs'

async function debFixture(t) {
  const { pkg,source } = await targetPackage(t,'linux')
  const calls = [], directory = await temporaryDirectory(t)
  const context = {
    uid:'1001', directory, source,
    account:uid => `ana:x:${uid}:1001::/home/ana:/bin/bash`,
    apt:async (tool,args,env) => {
      const path = args.at(-1)
      calls.push({ tool,args,env,bytes:await readFile(path,'utf8'),mode:(await stat(path)).mode & 0o777 })
    },
  }
  return { pkg, context, calls }
}

test('polkit recebe só o comando fixo e o APT usa a cópia privada na conta autorizada', async t => {
  const { pkg, context, calls } = await debFixture(t)
  const grants = []
  const result = await installLinux(pkg,async (file,args,data) => {
    grants.push({ file,args })
    await applyDeb(context,data)
    return 0
  })
  assert.equal(result,'success')
  assert.deepEqual(grants,[{file:'/usr/bin/pkexec',args:['--disable-internal-agent','/opt/mirai/resources/app/desktop/linux-update.cjs']}])
  assert.equal(calls.length,1)
  const [{ tool,args,env,bytes,mode }] = calls
  assert.equal(tool,'/usr/bin/apt-get')
  assert.equal(env.MIRAI_SERVICE_USER,'ana')
  assert.equal(env.MIRAI_WORKSPACE_ROOT,undefined)
  assert.equal(env.SUDO_USER,undefined)
  assert.deepEqual(args.slice(0,-1),['--assume-yes','--no-remove','install'])
  assert.equal(args.at(-1).startsWith(context.directory),true)
  assert.match(args.at(-1),/\.deb$/)
  assert.equal(bytes,pkg.offer.file)
  if (process.platform !== 'win32') assert.equal(mode,0o600)
  assert.deepEqual(await readdir(context.directory),[])
})

test('recusar a autorização polkit ou falhar o comando não inicia uma segunda instalação', async t => {
  const { pkg } = await debFixture(t)
  for (const [code,result] of [[126,'denied'],[127,'denied'],[1,'failed']]) {
    const commands = []
    assert.equal(await installLinux(pkg,async tool => { commands.push(tool); return code }),result)
    assert.deepEqual(commands,['/usr/bin/pkexec'])
  }
})

test('o auxiliar do DEB rejeita UID inválido, root e conta divergente do polkit', async t => {
  const { pkg, context, calls } = await debFixture(t)
  for (const change of [{uid:'0'},{uid:undefined},{uid:'-1'},{uid:'1001;other'},
    {account:() => 'ana:x:1000:1000::/home/ana:/bin/bash'},{account:() => 'root:x:1001:0::/root:/bin/sh'}]) {
    await assert.rejects(installLinux(pkg,async (_,__,data) => applyDeb({ ...context,...change },data)))
  }
  assert.deepEqual(calls,[])
})

test('a área protegida rejeita DEB alterado, versão antiga ou assinatura inválida e apaga o arquivo', async t => {
  for (const change of ['signature','current','large','short','hash']) {
    const { pkg, context, calls } = await debFixture(t)
    if (change === 'signature') pkg.signed.signature = 'bad'
    if (change === 'current') context.source.installed.version = '0.10.0'
    if (change === 'large') await writeFile(pkg.path,`${pkg.offer.file}x`)
    if (change === 'short') await writeFile(pkg.path,'')
    if (change === 'hash') await writeFile(pkg.path,Buffer.alloc(pkg.offer.size))
    await assert.rejects(installLinux(pkg,async (_,__,data) => applyDeb(context,data)))
    assert.deepEqual(calls,[])
    assert.deepEqual(await readdir(context.directory),[])
  }
})

test('o DEB instala o auxiliar restrito e o agente polkit, mantendo o postinst na conta selecionada', async () => {
  const recipe = await readFile('apps/desktop/packaging/installers/linux.sh','utf8')
  assert.match(recipe,/^Depends: .*pkexec/m)
  assert.match(recipe,/755 .*desktop\/linux-update\.cjs/)
  assert.match(recipe,/--root-owner-group/)
  const postinst = await readFile('apps/desktop/packaging/installers/postinst','utf8')
  assert.match(postinst,/account=.*MIRAI_SERVICE_USER/)
  assert.match(postinst,/exec runuser -u "\$account"/)
})

import { installMac } from '../src/updates/mac.ts'

const macApp = '/Applications/Mirai.app/Contents/MacOS/Mirai'
for (const arch of ['arm64','x64']) {
  test(`o macOS ${arch} encaminha ao auxiliar de Aplicativos apenas o PKG certo com o manifesto original`, async t => {
    const { pkg,source } = await targetPackage(t,'darwin',arch)
    const calls = []
    assert.equal(await installMac(macApp,pkg,source,'pt-BR',async (file,args) => {
      calls.push({file,args,bytes:await readFile(args[0],'utf8')})
      return 0
    }),'success')
    assert.deepEqual(calls,[{
      file:'/Applications/Mirai.app/Contents/MacOS/MiraiUpdate', bytes:`Mirai-0.10.0-macos-${arch}.pkg`,
      args:[pkg.path,pkg.signed.manifest,pkg.signed.signature,'pt-BR'],
    }])
  })
}

test('o macOS distingue recusa de autorização de erro do instalador e não repete a solicitação', async t => {
  const { pkg,source } = await targetPackage(t,'darwin')
  for (const [code,outcome] of [[126,'denied'],[1,'failed'],[-1,'failed']]) {
    const commands = []
    assert.equal(await installMac(macApp,pkg,source,'en',async file => { commands.push(file); return code }),outcome)
    assert.deepEqual(commands,['/Applications/Mirai.app/Contents/MacOS/MiraiUpdate'])
  }
})

test('app fora de Aplicativos, pacote adulterado e troca de arquitetura não pedem autorização no Mac', async t => {
  const { pkg,source } = await targetPackage(t,'darwin')
  const calls = [], run = async file => calls.push(file)
  assert.equal(await installMac('/tmp/Mirai.app/Contents/MacOS/Mirai',pkg,source,'en',run),'failed')
  assert.equal(await installMac(macApp,pkg,{ ...source,installed:{ ...source.installed,arch:'arm64' } },'en',run),'failed')
  assert.equal(await installMac(macApp,{ ...pkg, signed:{ ...pkg.signed,signature:'bad' } },source,'en',run),'failed')
  await writeFile(pkg.path,Buffer.alloc(pkg.offer.size))
  assert.equal(await installMac(macApp,pkg,source,'en',run),'failed')
  assert.deepEqual(calls,[])
})

test('a autorização temporária do Mac restringe o daemon ao binário do bundle e confere a cópia antes do installer', async () => {
  const files = 'apps/desktop/packaging/installers/'
  const recipe = await readFile(files+'dev.mirai.desktop.update.plist','utf8')
  assert.match(recipe,/<key>BundleProgram<\/key>\s*<string>Contents\/MacOS\/MiraiUpdate<\/string>/)
  assert.doesNotMatch(recipe,/KeepAlive|RunAtLoad|\/tmp/)
  const swift = await readFile(files+'MiraiUpdate.swift','utf8')
  assert.match(swift,/SMAppService\.daemon/)
  assert.match(swift,/\.unregister\(/)
  assert.match(swift,/setCodeSigningRequirement/)
  assert.match(swift,/isValidSignature[\s\S]+SHA256[\s\S]+--check-signature[\s\S]+\/usr\/sbin\/installer/)
  if (process.platform === 'darwin') {
    const { execFileSync } = await import('node:child_process')
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
    execFileSync('/usr/bin/xcrun',['swiftc','-target',`${arch}-apple-macosx13.0`,'-typecheck',files+'MiraiUpdate.swift'])
    assert.match(execFileSync('/usr/bin/plutil',['-lint',files+'dev.mirai.desktop.update.plist'],{encoding:'utf8'}),/OK/)
  }
})

import { updateConfiguration, macSigning } from '../packaging/update-config.mjs'
import { verifyUpdateBundle } from '../packaging/verify.mjs'
import { packagedSource, reopenOptions } from '../src/updates/configuration.ts'
import { nodeBuildOptions, buildLinuxUpdate } from '../../../scripts/build-node.mjs'

const publicPEM = keys.publicKey.export({ format:'pem',type:'spki' })
const productionConfig = () => updateConfiguration('0.9.0','linux',{ MIRAI_UPDATE_PUBLIC_KEY:publicPEM })
const rehearsal = () => updateConfiguration('0.9.0','linux',{ MIRAI_UPDATE_TEST_PUBLIC_KEY:publicPEM })
const localUpdate = { MIRAI_UPDATE_TEST_ORIGIN:'http://127.0.0.1:3214', MIRAI_UPDATE_TEST_PORT:'9223' }

test('somente chave pública Ed25519 entra no pacote e a produção rejeita insumos de ensaio', () => {
  const prod = productionConfig(), local = updateConfiguration('0.9.0','linux',{})
  assert.equal(prod.mode,'production')
  assert.equal(prod.publicKey,publicPEM)
  assert.equal(local.mode,'test')
  assert.notEqual(local.publicKey,publicPEM)
  assert.notEqual(local.publicKey,updateConfiguration('0.9.0','linux',{}).publicKey)
  assert.equal(rehearsal().mode,'test')
  for (const value of [{ MIRAI_UPDATE_TEST_PUBLIC_KEY:publicPEM },localUpdate,
    { MIRAI_UPDATE_PUBLIC_KEY:keys.privateKey.export({ format:'pem',type:'pkcs8' }) },
    { MIRAI_UPDATE_PUBLIC_KEY:'bad' },{ MIRAI_UPDATE_PUBLIC_KEY:'' },
    { MIRAI_UPDATE_PUBLIC_KEY:generateKeyPairSync('x25519').publicKey.export({format:'pem',type:'spki'}) }]) {
    assert.throws(() => updateConfiguration('0.9.0','linux',{ MIRAI_UPDATE_PUBLIC_KEY:publicPEM,...value }))
  }
})

test('apenas o ensaio aceita origem loopback e repassa porta numérica sem exportar variáveis de teste', async () => {
  const urls = []
  const capture = async url => { urls.push(url); return new Response('{}') }
  const testSource = packagedSource(rehearsal(),installed,localUpdate,capture)
  const prod = packagedSource(productionConfig(),installed,localUpdate,capture)
  await check(testSource)
  await check(prod)
  assert.deepEqual(urls,['http://127.0.0.1:3214/repos/Wuerike/mirai/releases/latest',latest])
  for (const origin of ['http://localhost:3214','https://127.0.0.1:1234','http://127.0.0.1:123/a','http://127.0.0.1:3214@other']) {
    assert.throws(() => packagedSource(rehearsal(),installed,{ MIRAI_UPDATE_TEST_ORIGIN:origin }))
  }
  assert.throws(() => packagedSource(rehearsal(),updated,localUpdate))
  const env = { ...localUpdate,MIRAI_UPDATE_TEST_PUBLIC_KEY:publicPEM,HOME:'home' }
  assert.deepEqual(reopenOptions(rehearsal(),env),{ args:['--remote-debugging-port=9223'],env:{HOME:'home'} })
  assert.deepEqual(reopenOptions(productionConfig(),env),{ args:[],env:{HOME:'home'} })
  for (const port of ['80','65536','1345 foo','1e4']) {
    assert.throws(() => reopenOptions(rehearsal(),{ ...env,MIRAI_UPDATE_TEST_PORT:port }))
  }
})

test('a distribuição inclui o supervisor e o código fixo do polkit, recusando chave trocada e ausência de cada entrada', async t => {
  const desktop = await temporaryDirectory(t)
  const config = productionConfig()
  const helper = join(desktop,'helper.cjs'), linux = join(desktop,'linux-update.cjs')
  await build({ ...nodeBuildOptions, entryPoints:[nodeBuildOptions.entryPoints['desktop/helper']],
    outdir:undefined, outfile:helper,sourcemap:false })
  await buildLinuxUpdate(linux)
  await writeFile(join(desktop,'update.json'),JSON.stringify(config))
  await verifyUpdateBundle(desktop,'linux',config)
  assert.match(await readFile(linux,'utf8'),/^#!\/opt\/mirai\/resources\/runtimes\/linux-x64\/bin\/node\n/)
  const child = spawn(process.execPath,[helper],{stdio:'ignore'})
  assert.equal((await once(child,'exit'))[0],1)
  await assert.rejects(verifyUpdateBundle(desktop,'linux',rehearsal()))
  await assert.rejects(verifyUpdateBundle(desktop,'linux',updateConfiguration('0.9.0','linux',{})))
  for (const file of [helper,linux,join(desktop,'update.json')]) {
    const bytes = await readFile(file)
    await rm(file)
    await assert.rejects(verifyUpdateBundle(desktop,'linux',config))
    await writeFile(file,bytes)
  }
})

test('o Mac manual valida a oferta de produção e encaminha à release sem iniciar o instalador', async t => {
  const config=updateConfiguration('0.9.0','darwin',{MIRAI_MAC_MANUAL:'1',MIRAI_UPDATE_PUBLIC_KEY:publicPEM})
  assert.equal(config.mode,'production')
  assert.equal(config.teamID,null)
  const source=packagedSource(config,{...installed,platform:'darwin'})
  assert.equal(source.manualInstall,true)
  const app=await controlled(t,{manualInstall:source.manualInstall,installed:source.installed})
  await app.act('check')
  const {offer,actions}=app.snapshot()
  assert.deepEqual(actions,['check','notes','defer'])
  await app.act('notes',offer.offerId)
  assert.deepEqual(app.notes,['https://github.com/Wuerike/mirai/releases/tag/v0.10.0'])
  for (const action of ['download','install','retry']) await assert.rejects(app.act(action,offer.offerId))
  assert.equal(app.installs.length,0)
})

test('a distribuição do Mac exige identidades de aplicativo e instalador da mesma equipe', () => {
  const env = {
    MIRAI_MAC_APPLICATION_IDENTITY:'Developer ID Application: Mirai (AB12345678)',
    MIRAI_MAC_INSTALLER_IDENTITY:'Developer ID Installer: Mirai (AB12345678)',
    MIRAI_UPDATE_PUBLIC_KEY:publicPEM,
  }
  assert.equal(updateConfiguration('0.9.0','darwin',env).teamID,'AB12345678')
  assert.equal(macSigning(env).installer,env.MIRAI_MAC_INSTALLER_IDENTITY)
  for (const identity of [undefined,'-',env.MIRAI_MAC_APPLICATION_IDENTITY,'Developer ID Installer: Other (XY12345678)']) {
    assert.throws(() => updateConfiguration('0.9.0','darwin',{ ...env,MIRAI_MAC_INSTALLER_IDENTITY:identity }))
  }
  assert.throws(() => updateConfiguration('0.9.0','darwin',{ MIRAI_UPDATE_PUBLIC_KEY:publicPEM }))
})

import { EventEmitter } from 'node:events'
import { desktopUpdates, launchHelper } from '../src/updates/desktop.ts'

async function desktopFixture(t, changes={}) {
  const { windows, options, order } = exitFixture([async () => {},async () => {}])
  const profile = changes.profile ?? await temporaryDirectory(t)
  const program = join(profile,'service.cjs')
  const bytes = 'service build B'
  await writeFile(program,bytes)
  const info = { ...serviceInfo,build:sha256(bytes).slice(0,16) }
  const remote = github()
  const sessions = []
  let instance
  t.after(() => instance?.dispose())
  const settings = {
    profile,program,windows:options.windows,origin:options.origin,quit:options.quit,
    executable:join(profile,'Mirai'),openNotes:async () => {},
    source:{ installed,publicKey:keys.publicKey,clock:fakeClock(),transport:async (url,init) =>
      url.endsWith('.deb') ? new Response(payload) : remote.transport(url,init) },
    gateway:{
      updateStatus:async () => ({turns:0,terminals:0,otherClient:false}),
      reserveUpdate:options.reserve,
      request:async request => {
        assert.equal(request.action,'system.info')
        assert.equal(request.target.environmentId,'local')
        order.push('system.info')
        return info
      },
    },
    launch:async session => {
      sessions.push(session)
      return options.launch(session.servicePid)
    },
    ...changes,
  }
  async function start() {
    instance = await desktopUpdates(settings)
    return instance
  }
  return { windows, profile, settings, order, info, remote, sessions, start }
}

test('o ciclo do desktop consulta ao abrir e produz uma só autorização depois da reserva e das gravações', async t => {
  const { start, order, sessions, remote, profile, settings } = await desktopFixture(t)
  const { controller, dispose } = await start()
  await controller.act('check')
  assert.deepEqual(remote.requests.map(row=>row.url),metadata)
  const { offerId } = controller.snapshot().offer
  await controller.act('download',offerId)
  assert.deepEqual(order,[])
  await Promise.all([controller.act('install',offerId),controller.act('install',offerId)])
  assert.deepEqual(order,['save0','save1','reserve','launch 215','commit','authorize','exit'])
  const attempt = updateCache(profile).attempt
  assert.equal(attempt.step,'shutdown')
  assert.deepEqual(sessions,[{ id:attempt.id,profile,executable:settings.executable,desktopPid:process.pid,
    servicePid:215,offerId,version:'0.10.0' }])
  dispose()
})

test('travas de outra abertura ou troca impedem limpeza do cache e consulta antes de obter o perfil', async t => {
  const { start, profile, settings, remote } = await desktopFixture(t)
  for (const role of ['desktop','helper']) {
    const release = profileLock(profile,role)
    const path = updateCache(profile).partialPath()
    await writeFile(path,'in progress')
    try {
      await assert.rejects(desktopUpdates(settings))
      assert.equal(await readFile(path,'utf8'),'in progress')
      assert.deepEqual(remote.requests,[])
    } finally { release() }
  }
  const { controller, dispose } = await start()
  await controller.act('check')
  assert.equal(controller.snapshot().offer.version,'0.10.0')
  dispose()
})

test('erro ao iniciar o auxiliar conserva as janelas e o pacote e permite nova confirmação', async t => {
  const { start, windows, order, profile } = await desktopFixture(t,{ launch:async () => { throw Error('unavailable') } })
  const { controller, dispose } = await start()
  await controller.act('check')
  const { offerId } = controller.snapshot().offer
  await controller.act('download',offerId)
  await controller.act('install',offerId)
  assert.deepEqual(order,['save0','save1','reserve','cancel'])
  assert.equal(controller.snapshot().prepareError,'helper')
  assert.ok(controller.snapshot().actions.includes('install'))
  assert.ok(windows.every(window => window.enabled))
  const cache = updateCache(profile)
  assert.equal(cache.attempt.result,'failed')
  assert.equal(cache.ready.offerId,offerId)
  dispose()
})

function returnChannel(profile,id) {
  const messages = []
  const release = profileLock(profile,'helper')
  const channel = new EventEmitter()
  channel.connected = true
  channel.send = (message,done) => {
    messages.push(message)
    if (message.type === 'desktop') {
      assert.throws(() => profileLock(profile,'desktop'))
      release()
      queueMicrotask(() => channel.emit('message',{type:'confirm',id,publicKey:publicPEM}))
    }
    done?.(null)
    return true
  }
  return { channel,messages,release }
}

test('a versão nova confirma janela e build no perfil certo sem adotar a chave de ensaio para outras ofertas', async t => {
  const { profile,id,path } = await attempted(t)
  const { channel,messages,release } = returnChannel(profile,id)
  t.after(release)
  const { settings, start, order } = await desktopFixture(t,{ profile,id,channel })
  const nextKey = generateKeyPairSync('ed25519').publicKey
  settings.source = { ...settings.source,installed:updated,publicKey:nextKey }
  const future = nextRelease()
  settings.source.transport = async url => url === latest ? Response.json(future.release)
    : new Response(Buffer.from(url.endsWith('.json') ? future.manifest : future.signature,'base64'))
  const { controller, opened, dispose } = await start()
  assert.deepEqual(messages,[{type:'desktop',id,profile}])
  assert.deepEqual(await readFile(path),payload)
  await opened()
  await controller.act('check')
  assert.deepEqual(order,['system.info'])
  assert.deepEqual(messages,[{type:'desktop',id,profile},{type:'opened',id}])
  assert.deepEqual(controller.snapshot().attempt,{version:'0.10.0',result:'success'})
  assert.equal(controller.snapshot().checkState,'unavailable')
  assert.equal(controller.snapshot().offer,undefined)
  assert.equal(updateCache(profile).attempt,undefined)
  await assert.rejects(readFile(path),{code:'ENOENT'})
  dispose()
})

test('uma recusa na versão antiga e um serviço incompatível na nova continuam sem sucesso', async t => {
  for (const reason of ['denied','mismatch','unavailable']) {
    const { profile,id,path } = await attempted(t,reason === 'denied' ? 'denied' : 'success')
    const { channel,messages,release } = returnChannel(profile,id)
    t.after(release)
    const { settings, start, info } = await desktopFixture(t,{ profile,id,channel })
    if (reason !== 'denied') settings.source.installed = updated
    if (reason === 'mismatch') info.build = 'old'
    if (reason === 'unavailable') settings.gateway.request = async () => { throw Error('offline') }
    const desktop = await start()
    await desktop.opened()
    assert.deepEqual(desktop.controller.snapshot().attempt,{version:'0.10.0',result:reason})
    assert.deepEqual(messages.at(-1),{type:'opened',id})
    assert.deepEqual(await readFile(path),payload)
    desktop.dispose()
  }
})

test('a reabertura não admite outro ID ou canal ausente e deixa o perfil reutilizável', async t => {
  const { profile,id,path } = await attempted(t)
  const { channel,release } = returnChannel(profile,'wrong')
  t.after(release)
  const { settings } = await desktopFixture(t,{profile,id,channel})
  await assert.rejects(desktopUpdates(settings))
  await assert.rejects(desktopUpdates({ ...settings,channel:{connected:false} }))
  assert.deepEqual(await readFile(path),payload)
  profileLock(profile,'desktop')()
})

test('a cópia temporária recebe o cancelamento no IPC sem instalar nem deixar o runtime no perfil', async t => {
  const { profile, attempts, id, pkg } = await attempted(t,'interrupted')
  const desktop = await temporaryDirectory(t)
  await build({ ...nodeBuildOptions, entryPoints:[nodeBuildOptions.entryPoints['desktop/helper']],
    outdir:undefined, outfile:join(desktop,'helper.cjs'),sourcemap:false })
  await writeFile(join(desktop,'update.json'),JSON.stringify(rehearsal()))
  const helper = await launchHelper({ profile, id, servicePid:123,desktopPid:process.pid,
    executable:join(desktop,'Mirai'),offerId:pkg.offer.offerId,version:pkg.offer.version },
    { desktop,runtime:process.execPath,locale:'pt-BR' })
  assert.throws(() => profileLock(profile,'helper'))
  await helper.cancel()
  assert.equal(attempts.pending().result,'interrupted')
  assert.deepEqual(await readFile(pkg.path),payload)
  profileLock(profile,'helper')()
  assert.deepEqual((await readdir(profile)).filter(path=>path.startsWith('mirai-helper-')),[])
})

test('abrir manualmente com registro residual de sucesso exige confirmar novamente a versão e o serviço', async t => {
  const { profile,path } = await attempted(t)
  const { settings, start, order } = await desktopFixture(t,{ profile })
  settings.source.installed = updated
  const { controller, opened, dispose } = await start()
  await opened()
  await controller.act('check')
  assert.deepEqual(controller.snapshot().attempt,{ version:'0.10.0',result:'mismatch' })
  assert.deepEqual(await readFile(path),payload)
  await controller.act('retry')
  assert.deepEqual(controller.snapshot().attempt,{ version:'0.10.0',result:'success' })
  assert.equal(order.filter(step=>step==='system.info').length,2)
  await assert.rejects(readFile(path),{ code:'ENOENT' })
  dispose()
})

test('um erro de configuração do pacote não pode burlar o controle de concorrência ou apagar dados', async t => {
  const { settings, profile } = await desktopFixture(t)
  const path = updateCache(profile).partialPath()
  await writeFile(path,'active')
  const release = profileLock(profile,'helper')
  settings.source = () => { throw Error('corrupt config') }
  try {
    await assert.rejects(desktopUpdates(settings),{name:'ProfileInUse'})
  } finally { release() }
  await assert.rejects(desktopUpdates(settings),/corrupt config/)
  assert.equal(await readFile(path,'utf8'),'active')
  profileLock(profile,'desktop')()
})

import { updateApi, registerUpdateIpc } from '../src/updates/ipc.ts'

function updateWindow(controller) {
  const handlers = new Map()
  const listeners = new Map()
  const frame = { url:'file:///ui/index.html' }
  const sender = { mainFrame:frame, isDestroyed:() => false, send:(channel,state) => ipc.emit(channel,{},state) }
  const event = { senderFrame:frame, sender }
  const ipc = new EventEmitter()
  ipc.invoke = async (channel,...args) => handlers.get(channel)(event,...args)
  registerUpdateIpc({handle:(name,handler) => handlers.set(name,handler)}, request => {
    if (request.sender !== sender || request.senderFrame !== frame || request.senderFrame.url !== 'file:///ui/index.html') throw Error('Untrusted')
    return listeners
  },controller)
  return { api:updateApi(ipc),ipc,listeners,event }
}

test('a ponte de atualização verifica a janela e o frame em todas as operações', async t => {
  const controller = await controlled(t)
  const {event,ipc,listeners} = updateWindow(controller)
  const trusted = {...event}
  for (const changed of [{sender:{}},{senderFrame:null},{senderFrame:{...event.senderFrame}}]) {
    Object.assign(event,trusted,changed)
    for (const [name,...args] of [['snapshot'],['status',crypto.randomUUID()],['act','check'],['subscribe',crypto.randomUUID()],['unsubscribe',crypto.randomUUID()]]) {
      await assert.rejects(ipc.invoke('mirai:updates:'+name,...args),/Untrusted/)
    }
  }
  assert.equal(listeners.size,0)
})

test('a ponte não aceita URLs, caminhos, ações internas nem parâmetros extras', async t => {
  const controller = await controlled(t)
  const {api,ipc} = updateWindow(controller)
  await api.act('check')
  const {offerId} = (await api.snapshot()).offer
  for (const args of [['notes','https://example.org/'],['install','/tmp/installer'],['notes',offerId,'https://example.org/'],
    ['install',{offerId,password:'test'}],['install',offerId,{password:'test'}],
    ['check',offerId],['updates.reserve'],['download',{offerId,path:'/tmp/package'}],['download','0'.repeat(64)],['download']]) {
    await assert.rejects(ipc.invoke('mirai:updates:act',...args))
  }
  assert.deepEqual(controller.calls,metadata)
  assert.deepEqual(controller.notes,[])
  assert.deepEqual(controller.installs,[])
  await api.act('notes',offerId)
  assert.deepEqual(controller.notes,['https://github.com/Wuerike/mirai/releases/tag/v0.10.0'])
})

test('o assinante recebe o estado inicial e revisões crescentes até o descarte da janela', async t => {
  const controller = await controlled(t)
  const {api,ipc,listeners} = updateWindow(controller)
  const states = []
  const stop = api.subscribe(state => states.push(state))
  await api.act('check')
  assert.deepEqual(states.map(state => state.checkState),['checking','available'])
  assert.deepEqual(states[1],await api.snapshot())
  assert.ok(states[0].revision < states[1].revision)
  assert.equal(states[1].checkRevision,states[0].revision)
  for (const old of states.slice().reverse()) ipc.emit(ipc.eventNames()[0],{},old)
  assert.equal(states.length,2)
  assert.equal(listeners.size,1)
  for (const dispose of listeners.values()) dispose()
  await api.act('check')
  assert.equal(states.length,2)
  stop()
  assert.equal(listeners.size,0)
  assert.equal(ipc.eventNames().length,0)
})

test('sem chave de desenvolvimento a ponte não cria ofertas nem registra assinantes no desktop', async () => {
  const {api,listeners} = updateWindow()
  const stop = api.subscribe(() => assert.fail('unexpected offer'))
  assert.equal(await api.snapshot(),undefined)
  assert.equal(listeners.size,0)
  await assert.rejects(api.act('check'))
  stop()
})

import { updateCheckError, updateView } from '../../ui/src/updates/model.ts'

const updateState = {
  installed:'0.2.0',offer:{version:'0.3.0',size:422000000,platform:'win32',arch:'x64'},
  downloadState:'idle',actions:['check','notes','defer','download'],received:0,
  blockers:{turns:0,terminals:0,otherClient:false,unknown:false},
}

test('os detalhes mostram as duas versões, plataforma, MB e as ações de oferta nos dois idiomas', () => {
  for (const [locale,installedText,title,download,defer,notes] of [
    ['pt-BR','Versão instalada · 0.2.0','Mirai 0.3.0 disponível','Baixar · 422 MB','Lembrar amanhã','Ver novidades'],
    ['en','Installed version · 0.2.0','Mirai 0.3.0 is available','Download · 422 MB','Remind me tomorrow','Release notes'],
  ]) {
    const view = updateView(updateState,locale)
    assert.equal(view.installed,installedText)
    assert.equal(view.title,title)
    assert.equal(view.file,'Windows x64 · .exe · 422 MB')
    assert.deepEqual(view.buttons.map(b => [b.action,b.label]),[['notes',notes],['defer',defer],['download',download]])
  }
  for (const [platform,arch,file] of [['linux','x64','Linux x64 · .deb'],['darwin','arm64','macOS arm64 · .pkg'],['darwin','x64','macOS x64 · .pkg']]) {
    assert.equal(updateView({...updateState,offer:{...updateState.offer,platform,arch}},'en').file,file+' · 422 MB')
  }
})

test('durante a transferência o painel compara os bytes e oferece cancelar e ocultar', () => {
  const view = updateView({...updateState,downloadState:'downloading',received:105500000,actions:['check','notes','cancel']},'pt-BR')
  assert.equal(view.notice,'Baixando 25%')
  assert.equal(view.progress,'105,5 de 422 MB')
  assert.deepEqual(view.buttons.map(b => b.label),['Cancelar','Ocultar'])
  const verifying = updateView({...updateState,downloadState:'verifying',actions:['check','notes']},'pt-BR')
  assert.match(verifying.title,/Verificando/)
  assert.deepEqual(verifying.buttons.map(b => b.action),['close'])
})

test('o painel informa o motivo do descarte e permite tentar de novo sem instalar', () => {
  for (const [failure,expected] of [['timeout',/60 s/],['disk',/gravar/],['integrity',/verificação.*descartado/],['network',/rede/],['space',/espaço/]]) {
    const view = updateView({...updateState,downloadState:'failed',failure,actions:['check','notes','retry']},'pt-BR')
    assert.match(view.error,expected)
    assert.deepEqual(view.buttons.map(b => b.action),['retry'])
  }
})

test('o pacote bloqueado mantém o botão de instalação desabilitado e contagens com flexão', () => {
  const state = {...updateState,downloadState:'ready',actions:['check','notes'],blockers:{turns:1,terminals:3}}
  const pt = updateView(state,'pt-BR')
  assert.equal(pt.warning,'1 agente em execução e 3 terminais abertos')
  assert.equal(updateView(state,'en').warning,'1 running agent and 3 open terminals')
  assert.deepEqual(pt.buttons.map(b => [b.label,!!b.disabled]),[['Voltar à atividade',false],['Instalar e reiniciar',true]])
  for (const [blockers,reason] of [[{unknown:true},/serviço/],[{otherClient:true},/cliente/]]) {
    const view = updateView({...state,blockers},'pt-BR')
    assert.match(view.warning,reason)
    assert.equal(view.buttons.find(b => b.action==='install').disabled,true)
  }
})

test('o pacote liberado exige confirmação separada e permite fechar sem instalá-lo', () => {
  const ready = {...updateState,downloadState:'ready',actions:['check','notes','install']}
  const view = updateView(ready,'pt-BR')
  assert.equal(view.warning,undefined)
  assert.deepEqual(view.buttons.map(b => [b.action,b.label,!!b.disabled]),[
    ['close','Agora não',false],['install','Instalar e reiniciar',false],
  ])
  const preparing = updateView({...ready,actions:['check'],preparing:true},'en')
  assert.match(preparing.title,/Preparing/)
  assert.deepEqual(preparing.buttons,[])
  for (const [prepareError,reason] of [['save',/rascunhos/],['helper',/instalador/],['service',/serviço/]]) {
    assert.match(updateView({...ready,prepareError},'pt-BR').error,reason)
  }
})

test('uma tentativa incompleta substitui a confirmação mesmo com pacote verificado', () => {
  const view = updateView({...updateState,downloadState:'ready',actions:['check','notes','retry'],
    attempt:{version:'0.3.0',result:'denied'}},'en')
  assert.match(view.error,/authorization.*denied/i)
  assert.deepEqual(view.buttons.map(b => b.action),['retry'])
  assert.equal(updateView({...updateState,deferred:true},'en').notice,undefined)
})

import { smokeOptions, smokeSource, assertReturn } from '../packaging/update-smoke.mjs'

test('o ensaio instalado exige revisão completa e consentimento explícito para uma máquina descartável', () => {
  const args=['--from','A.deb','--to','B','--out','evidence','--revision','a'.repeat(40)]
  assert.throws(()=>smokeOptions(args))
  assert.throws(()=>smokeOptions(['--disposable',...args.slice(0,-1),'main']))
  assert.throws(()=>smokeOptions(['--disposable',...args,'--command','anything']))
  assert.equal(smokeOptions(['--disposable',...args]).revision,'a'.repeat(40))
})

test('a fonte de ensaio entrega ao controlador o pacote exato de B apenas após o consentimento', async t => {
  const options=await distribution(t)
  await signDistribution(options)
  const server=await smokeSource(options.directory,installed,keys.publicKey)
  t.after(server.close)
  const transport=(url,options)=>fetch(server.origin+new URL(url).pathname,options)
  const app=await controlled(t,{transport})
  await app.act('check')
  assert.equal(server.downloads(),0)
  assert.equal(app.snapshot().offer.version,'0.10.0')
  await app.act('download',app.snapshot().offer.offerId)
  assert.equal(server.downloads(),1)
  assert.equal(app.snapshot().downloadState,'ready')
  assert.equal(await readFile(app.cache.packagePath(server.offer),'utf8'),packages[0].file)
  assert.equal((await fetch(server.origin+'/Wuerike/mirai/releases/download/v0.10.0/'+packages[1].file)).status,404)
  assert.equal((await fetch(server.origin+'/../../package.json')).status,404)
})

test('a fonte local recusa chave alheia, versão anterior e arquivo trocado antes de abrir o desktop', async t => {
  const {directory,...options}=await distribution(t)
  await signDistribution({directory,...options})
  await assert.rejects(smokeSource(directory,installed,generateKeyPairSync('ed25519').publicKey))
  await assert.rejects(smokeSource(directory,{...installed,version:'0.11.0'},keys.publicKey))
  await writeFile(join(directory,packages[0].file),Buffer.alloc(packages[0].size))
  await assert.rejects(smokeSource(directory,installed,keys.publicKey))
})

function sampleReturn() {
  const before={version:'0.9.0',account:'tester',profile:sha256('profile'),instances:1,pid:23,
    servicePid:24,serviceBuild:'a'.repeat(16),apiRevision:SERVICE_API_REVISION,
    data:{activity:sha256('activity'),conversation:sha256('conversation'),tabs:sha256('tabs'),draft:sha256('draft')}}
  return {before,after:{...before,pid:25,servicePid:26,serviceBuild:'b'.repeat(16),version:'0.10.0'}}
}

test('a prova de retorno exclui conta, perfil ou processo errado e qualquer perda dos dados', () => {
  const {before,after}=sampleReturn()
  assertReturn(before,after,'0.10.0')
  for (const change of [{account:'other'},{profile:sha256('other')},{instances:0},{instances:2},{pid:23},
    {servicePid:24},{serviceBuild:''},{apiRevision:0},{version:'0.9.0'},...Object.keys(before.data).map(key=>({data:{...before.data,[key]:sha256('lost')}}))]) {
    assert.throws(()=>assertReturn(before,{...after,...change},'0.10.0'))
  }
})

test('a reabertura remove o modo Node do Electron e os descritores herdados antes do novo IPC', () => {
  for (const mode of ['test','production']) {
    const {env}=reopenOptions({mode},{
      ELECTRON_RUN_AS_NODE:'1',NODE_CHANNEL_FD:'3',NODE_CHANNEL_SERIALIZATION_MODE:'json',
      MIRAI_WORKSPACE_ROOT:'/tmp/activities',LANG:'pt_BR.utf8',PATH:'/usr/bin',
    })
    assert.deepEqual(env,{MIRAI_WORKSPACE_ROOT:'/tmp/activities',LANG:'pt_BR.utf8',PATH:'/usr/bin'})
  }
})

import { verifyEvidenceSet, verifyTransition, verifyTransitions } from '../packaging/verify.mjs'

const revision='5'.repeat(40)
function exampleTransition() {
  const {before,after}=sampleReturn()
  const history=['prepare','shutdown','verify','install','reopen','confirm'].map((step,i)=>({
    step,from:before.version,to:after.version,at:1700000000000+i,result:i<4?'started':'success',
  }))
  const first={file:'Mirai-0.9.0-linux-x64.deb',size:500,sha256:sha256('first')}
  const {file,size,sha256:hash}=packages[0]
  const second={file,size,sha256:hash}
  const expected={revision,platform:'linux',arch:'x64',version:'0.10.0',first,second,
    result:'success',manifestHash:sha256('manifest'),testKeyId:keyId,serviceBuild:after.serviceBuild}
  const record={schema:1,revision,platform:'linux',arch:'x64',first,second,history,result:'success',downloads:1,
    authorization:{mechanism:'pkexec',result:'success'},
    before:{...before,account:sha256('tester'),mode:'test',keyId},
    after:{...after,account:sha256('tester'),mode:'test',keyId:sha256('other')},manifestHash:expected.manifestHash}
  return {record,expected}
}

test('a matriz de transições recusa o conjunto vazio e qualquer destino ausente ou duplicado', async t => {
  const directory=await temporaryDirectory(t)
  await assert.rejects(verifyTransitions({revision,version:'0.10.0',root:directory,installers:directory}))
  const names=['linux-x64','darwin-arm64','darwin-x64','win32-x64'].flatMap(id=>
    [id+'-success.json',...id==='win32-x64'?[]:[id+'-denied.json']])
  verifyEvidenceSet(names)
  const automatic=names.filter(name=>!name.startsWith('darwin-'))
  verifyEvidenceSet(automatic,true)
  assert.throws(()=>verifyEvidenceSet(automatic))
  for (const name of automatic) assert.throws(()=>verifyEvidenceSet(automatic.filter(n=>n!==name),true))
  for (const name of names) {
    assert.throws(()=>verifyEvidenceSet(names.filter(n=>n!==name)))
    assert.throws(()=>verifyEvidenceSet([...names,name]))
  }
})

test('a revisão, o build, os nomes e os hashes vinculam a prova aos pacotes testados', () => {
  const {record,expected}=exampleTransition()
  verifyTransition(record,expected)
  for (const change of [{revision:'0'.repeat(40)},{platform:'darwin'},{arch:'arm64'},{downloads:0},{downloads:2},
    {first:{...record.first,sha256:sha256('changed')}},{second:{...record.second,file:'unknown.deb'}},
    {manifestHash:sha256('other')},{after:{...record.after,serviceBuild:'c'.repeat(16)}},
    {before:{...record.before,keyId:sha256('untrusted')}},{before:{...record.before,mode:'production'}}]) {
    assert.throws(()=>verifyTransition({...record,...change},expected))
  }
})

test('a autorização do sistema exige o mecanismo correto e apenas o desfecho observado',()=>{
  const {record,expected}=exampleTransition()
  for (const [platform,mechanism] of [['linux','pkexec'],['darwin','SMAppService']]) {
    const required={...expected,platform}
    const observed={...record,platform,authorization:{mechanism,result:'success'}}
    verifyTransition(observed,required)
    const {authorization,...missing}=observed
    assert.throws(()=>verifyTransition(missing,required))
    for (const change of [{mechanism:'dialog'},{result:'denied'},{credential:'forbidden'}]) {
      assert.throws(()=>verifyTransition({...observed,authorization:{...authorization,...change}},required))
    }
  }
})

test('histórico incompleto, sem confirmação ou repetido não prova a instalação nativa',()=>{
  const {record,expected}=exampleTransition()
  for (const history of [[],record.history.slice(0,-1),record.history.toReversed(),[...record.history,...record.history],
    record.history.map(row=>({...row,from:'0.8.0'})),record.history.map(row=>row.step==='reopen'?{...row,result:'failed'}:row)]) {
    assert.throws(()=>verifyTransition({...record,history},expected))
  }
  assert.throws(()=>verifyTransition({...record,simulated:true},expected))
})

test('uma prova de autorização recusada exige reabertura de A com o perfil, o serviço e os dados de A',()=>{
  const {record,expected}=exampleTransition()
  const denied={...record,result:'denied',after:{...record.before,pid:93,servicePid:94},
    authorization:{mechanism:'pkexec',result:'denied'},
    history:record.history.slice(0,-1).map(row=>row.step==='reopen'?{...row,result:'denied'}:row)}
  const required={...expected,result:'denied'}
  verifyTransition(denied,required)
  assert.throws(()=>verifyTransition({...denied,authorization:record.authorization},required))
  for (const change of [{after:record.after},{after:{...denied.after,serviceBuild:'c'.repeat(16)}},
    {after:{...denied.after,data:{...denied.after.data,draft:sha256('lost')}}},{history:record.history}]) {
    assert.throws(()=>verifyTransition({...denied,...change},required))
  }
})

import { earlierVersion, prepareTrial, finalizeDistribution } from '../packaging/release.mjs'

test('A recebe versão anterior a B inclusive na virada de minor e major',()=>{
  for (const [current,earlier] of [['0.2.1','0.2.0'],['0.2.0','0.1.999'],['1.0.0','0.999.999']]) {
    assert.equal(earlierVersion(current),earlier)
    assert.equal(releaseStatus({...stable,tag_name:'v'+current},earlier),'newer')
  }
  for (const version of ['0.0.0','v1.0.0','01.0.1','0.1.0-preview']) assert.throws(()=>earlierVersion(version))
})

test('o manifesto efêmero assina os quatro bytes de B sem guardar a chave privada nem misturar produção',async t=>{
  const {directory}=await distribution(t)
  const destination=await temporaryDirectory(t)
  await prepareTrial({directory,destination,version:'0.10.0'})
  assert.deepEqual((await readdir(directory)).sort(),packages.map(p=>p.file).sort())
  assert.deepEqual((await readdir(destination)).sort(),['mirai-update.json','mirai-update.sig','public.pem'])
  const bytes=await readFile(join(destination,'mirai-update.json'))
  const signature=await readFile(join(destination,'mirai-update.sig'))
  assert.ok(verify(null,bytes,await readFile(join(destination,'public.pem')),signature))
  assert.equal(verify(null,bytes,keys.publicKey,signature),false)
  assert.deepEqual(JSON.parse(bytes).packages,packages.toSorted((a,b)=>['win32x64','linuxx64','darwinarm64','darwinx64'].indexOf(a.platform+a.arch)-
    ['win32x64','linuxx64','darwinarm64','darwinx64'].indexOf(b.platform+b.arch)))
  await rm(join(directory,packages[0].file))
  await assert.rejects(prepareTrial({directory,destination,version:'0.10.0'}))
})

test('sem a matriz o fechamento recusa produção e verify_only antes de assinar ou acessar uma chave privada',async t=>{
  const {directory}=await distribution(t)
  const root=await temporaryDirectory(t)
  for (const verifyOnly of [true,false]) {
    const env=new Proxy({}, {get(_,key){
      assert.equal(verifyOnly,false,'o ensaio não usa credenciais de produção')
      assert.equal(key,'MIRAI_UPDATE_PUBLIC_KEY')
      return keys.publicKey.export({type:'spki',format:'pem'})
    }})
    await assert.rejects(finalizeDistribution({directory,root,revision,version:'0.10.0',verifyOnly,env}),/ENOENT|provas nativas/)
    assert.deepEqual((await readdir(directory)).sort(),packages.map(p=>p.file).sort())
  }
})

test('RELEASE-03 verificação local e verify_only usam chaves de teste e não publicam',async t=>{
  const config=updateConfiguration('0.9.0','linux',{})
  assert.equal(config.mode,'test')
  assert.notEqual(config.publicKey,productionConfig().publicKey)
  const {directory}=await distribution(t)
  const destination=await temporaryDirectory(t)
  await prepareTrial({directory,destination,version:'0.10.0'})
  const trial=updateConfiguration('0.9.0','linux',{MIRAI_UPDATE_TEST_PUBLIC_KEY:await readFile(join(destination,'public.pem'),'utf8')})
  const bytes=await readFile(join(destination,'mirai-update.json'))
  const signature=await readFile(join(destination,'mirai-update.sig'))
  assert.equal(trial.mode,'test')
  assert.equal(verify(null,bytes,trial.publicKey,signature),true)
  assert.equal(verify(null,bytes,productionConfig().publicKey,signature),false)
  const env=new Proxy({},{get:()=>assert.fail('verify_only não pode ler credenciais de produção')})
  await assert.rejects(finalizeDistribution({directory,root:destination,revision,version:'0.10.0',verifyOnly:true,env}),/ENOENT/)
  assert.equal((await readdir(directory)).length,4)
  const workflow=await readFile('.github/workflows/release.yml','utf8')
  const [checks,publish]=workflow.split('\n  publish:\n')
  assert.match(checks,/node --test apps\/desktop\/test\/update-native.mjs/)
  assert.match(checks,/if: .*inputs.verify_only.*\n\s+run: node apps\/desktop\/packaging\/release.mjs verify-only/)
  assert.doesNotMatch(checks,/MIRAI_UPDATE_PRIVATE_KEY|gh release create|contents: write/)
  assert.match(publish,/if: .*![ ]*inputs.verify_only/)
  assert.match(publish,/needs: \[version, verify\]/)
  assert.match(publish,/MIRAI_UPDATE_PRIVATE_KEY: .*secrets\.MIRAI_UPDATE_PRIVATE_KEY/)
  assert.ok(publish.indexOf('release.mjs publish')>0 && publish.indexOf('gh release create')>publish.indexOf('release.mjs publish'))
  assert.match(publish,/files=\(.*mirai-update\.json mirai-update\.sig\)/)
})

test('uma troca de bytes entre a prova nativa e a assinatura final impede a publicação',async t=>{
  const options=await distribution(t)
  const expected=packages.map(({file,size,sha256})=>({file,size,sha256}))
  await signDistribution({...options,tested:expected})
  const signature=await readFile(join(options.directory,'mirai-update.sig'))
  await writeFile(join(options.directory,packages[1].file),Buffer.alloc(packages[1].size))
  await assert.rejects(signDistribution({...options,tested:expected}))
  assert.deepEqual(await readFile(join(options.directory,'mirai-update.sig')),signature)
})

test('AppImage abre a release sem oferecer o pacote deb ou executar o instalador',async t=>{
  const config=updateConfiguration(installed.version,'linux',{MIRAI_UPDATE_PUBLIC_KEY:publicPEM})
  assert.equal(packagedSource(config,installed).manualInstall,undefined)
  const source=packagedSource({...config,manualInstall:true},installed)
  const app=await controlled(t,{manualInstall:source.manualInstall})
  await app.act('check')
  const state=app.snapshot()
  assert.deepEqual(state.actions,['check','notes','defer'])
  for(const locale of ['pt-BR','en']){
    const view=updateView(state,locale)
    assert.equal(view.file,'Linux x64 · .AppImage')
    assert.match(view.hint,/AppImage/)
  }
  await app.act('notes',state.offer.offerId)
  assert.deepEqual(app.notes,['https://github.com/Wuerike/mirai/releases/tag/v0.10.0'])
  for(const action of ['download','install','retry'])await assert.rejects(app.act(action,state.offer.offerId))
})

test('a assinatura retoma a página inteira após falhas de sequência e de formato', async t => {
  const event = { sequence:7, operationId:'operation', target:{ environmentId:'local' }, kind:'tabs.created', payload:{} }
  const page = { events:[event, event] }
  const { gateway, requests } = await gatewayFixture(t, { 'events.read':page })
  const updates = []
  t.after(gateway.subscribe('local', 6, update => {
    updates.push(update)
    page.events = updates.length === 1 ? null : [event, { ...event, sequence:8 }]
  }))
  await t.waitFor(() => assert.equal(updates.at(-1)?.connected, true), { timeout:6000 })
  assert.deepEqual(requests.map(req => req.payload.after), [6,6,6])
  assert.deepEqual(updates.map(update => update.issue?.code), ['invalidEventSequenceOrEnvironment','invalidEventPage',undefined])
  assert.deepEqual(updates[2].events.map(item => item.sequence), [7,8])
})

test('saída verifica a confirmação perdida antes de repetir qualquer escrita',async()=>{
  const {page,writeDraft}=await editorRuntime(7)
  const file={kind:'file',target:{environmentId:'local',workspaceId:'one'},path:'private.txt'}
  const version={revision:2,base:'base'}
  const requests=[]
  let available=false
  page.mirai={command:async req=>{
    requests.push(req)
    if(!available)throw Object.assign(Error('SECRET'),{code:'ENOSPC'})
    return {confirmed:req.payload.verifyOperation===requests[0].operationId,revision:3,base:'new',content:'local',dirty:true}
  }}
  await assert.rejects(writeDraft(file,'local',version))
  assert.deepEqual(await page.miraiPrepareClose(),{operation:'draft.read',cause:'ENOSPC'})
  available=true
  assert.equal(await page.miraiPrepareClose(),null)
  assert.deepEqual(requests.map(req=>req.action),['draft.put','draft.read','draft.read'])
  assert.deepEqual(version,{revision:3,base:'new'})
})

test('saída mantém edição local em conflito e só tenta gravar sobre a revisão esperada',async()=>{
  const {page,writeDraft}=await editorRuntime(8)
  const file={kind:'file',target:{environmentId:'local',workspaceId:'one'},path:'private.txt'}
  const version={revision:2,base:'base'}
  let writes=0,revision=3
  page.mirai={command:async req=>{
    if(req.action==='draft.read')return {confirmed:false,revision,base:'base'}
    if(++writes<3)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    assert.equal(req.payload.content,'local')
    return {revision:3,base:'new',dirty:true}
  }}
  await assert.rejects(writeDraft(file,'local',version))
  assert.deepEqual(await page.miraiPrepareClose(),{operation:'draft.read',cause:'theDraftRevisionChanged'})
  assert.equal(writes,1)
  revision=2
  assert.deepEqual(await page.miraiPrepareClose(),{operation:'draft.put',cause:'EACCES'})
  assert.equal(await page.miraiPrepareClose(),null)
  assert.equal(writes,3)
  assert.equal(version.revision,3)
})

test('ao sair, a releitura de abas confirma uma gravação incerta sem repeti-la',async()=>{
  const {page,useTabStrips}=await editorRuntime(9)
  const target={environmentId:'local',workspaceId:'one'}
  const file={kind:'file',target,path:'a.txt'}
  let saved={revision:0,tabs:[],selected:null}
  let writes=0,offline=false
  page.mirai={command:async req=>{
    if(offline)throw Error('offline')
    if(req.action==='tabs.read')return saved
    assert.equal(req.action,'tabs.save')
    saved={...req.payload,revision:1}
    writes++
    offline=true
    throw Error('lost')
  }}
  await useTabStrips().update(target,{open:file})
  assert.deepEqual(await page.miraiPrepareClose(),{operation:'tabs.save',cause:'unknown'})
  offline=false
  assert.equal(await page.miraiPrepareClose(),null)
  assert.equal(writes,1)
})

test('Consulta de atualizações recusa resposta sem versão e limita consultas sem prazo válido', async () => {
  const clock = fakeClock()
  const options = github()
  for (const status of [403,429]) {
    const blocked = await check({ ...options, clock, transport:async()=>new Response(null,{status,
      headers:{'Retry-After':'9000000000000','X-RateLimit-Remaining':'0'}}) })
    assert.equal(blocked.failure,'rate-limit')
    assert.equal(blocked.cache.retryAt,clock.now()+60_000)
    assert.equal((await check({...options,clock,previous:blocked.cache})).failure,'rate-limit')
    assert.deepEqual(options.requests,[])
  }
  for (const data of [null,{},[],{tag_name:'v1.0.0'}]) {
    assert.equal((await check({...options,clock,transport:async()=>Response.json(data)})).failure,'response')
  }
})

test('Consulta de atualizações sinaliza assinatura recusada sem expor o motivo e permite reconectar', async t => {
  const {api,event,ipc,listeners} = updateWindow(await controlled(t))
  const frame = event.senderFrame
  event.senderFrame = null
  const failures = []
  const failed = (...args)=>failures.push(args)
  const stop = api.subscribe(assert.fail,failed)
  api.subscribe(assert.fail,failed)()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(failures,[[]])
  assert.equal(ipc.eventNames().length,0)
  event.senderFrame = frame
  stop()
  const states = []
  const off = api.subscribe(state=>states.push(state),failed)
  assert.deepEqual(states.at(-1),await api.snapshot())
  off()
  assert.equal(listeners.size,0)
})

test('A falha do navegador informa o endereço oficial sem repetir a abertura',async()=>{
  for(const target of packages)for(const locale of ['pt-BR','en']){
    const calls=[]
    await recoveryDialog({...target,version:'0.10.0'},locale,async(file,args)=>{
      calls.push({file,args})
      if(calls.length===2){
        if(locale==='en')throw Error('SECRET')
        return 1
      }
      return 0
    })
    assert.equal(calls.length,3)
    assert.equal(calls[0].file,calls[2].file)
    const message=calls[2].args.join(' ')
    assert.ok(message.includes(target.file))
    assert.ok(message.includes('https://github.com/Wuerike/mirai/releases/tag/v0.10.0'))
    assert.doesNotMatch(message,/SECRET/)
  }
})

test('Ações de atualização têm confirmação por janela e não são repetidas após perder a resposta',async t=>{
  const app=await controlled(t)
  const {api}=updateWindow(app)
  const id=crypto.randomUUID()
  await api.act('check')
  const {offerId}=(await api.snapshot()).offer
  const first=api.act('notes',offerId,id)
  assert.equal((await api.status(id)).status,'pending')
  await Promise.all([first,api.act('notes',offerId,id)])
  assert.deepEqual(await api.status(id),{status:'applied',state:await api.snapshot()})
  await api.act('notes',offerId,id)
  assert.equal(app.notes.length,1)
  assert.equal((await updateWindow(app).api.status(id)).status,'unknown')
  await assert.rejects(api.act('download',offerId,id))
  await assert.rejects(api.status('invalid'))
  const refused=crypto.randomUUID()
  await assert.rejects(api.act('install',offerId,refused))
  assert.equal((await api.status(refused)).status,'rejected')
})

test('A consulta de atualização separa janelas e não repete ações com recibo expirado',async ()=>{
  const actions=[]
  const handlers=new Map()
  registerUpdateIpc({handle:(channel,fn)=>handlers.set(channel,fn)},event=>event.owner,{
    snapshot:()=>({revision:actions.length}),
    act:async action=>{actions.push(action)}
  })
  const first={owner:new Map()},second={owner:new Map()}
  const act=handlers.get('mirai:updates:act'),status=handlers.get('mirai:updates:status')
  const id=crypto.randomUUID(),offer='a'.repeat(64)
  await act(first,'notes',offer,id)
  assert.throws(()=>act(first,'download',offer,id),/Conflicting/)
  await act(second,'defer',offer,id)
  for(let i=0;i<128;i++)await act(first,'notes',offer,crypto.randomUUID())
  for(let i=0;i<10;i++){
    assert.equal(status(first,id).status,'unknown')
    assert.equal(status(second,id).status,'applied')
    assert.equal(status({owner:new Map()},id).status,'unknown')
  }
  assert.equal(actions.length,130)
  assert.equal(actions.filter(action=>action==='defer').length,1)
})
