import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { signDistribution, verifyDistribution } from '../packaging/manifest.mjs'
import { readOffer } from '../src/updates/manifest.ts'
import { check } from '../src/updates/check.ts'
import { schedule } from '../src/updates/schedule.ts'
import { releaseStatus } from '../src/updates/release.ts'

const stable = { tag_name:'v0.10.0', draft:false, prerelease:false }

test('CHECK-06 0.10.0 supera 0.9.0 e versões iguais ou anteriores não geram oferta', () => {
  assert.equal(releaseStatus(stable, '0.9.0'), 'newer')
  for (const installed of ['0.10.0', '0.10.1', '0.11.0', '1.0.0']) {
    assert.equal(releaseStatus(stable, installed), 'current')
  }
  assert.equal(releaseStatus({ ...stable, tag_name:'v10.0.0' }, '9.99.99'), 'newer')
  assert.equal(releaseStatus({ ...stable, tag_name:'v0.9.11' }, '0.9.9'), 'newer')
  assert.equal(releaseStatus({ ...stable, tag_name:'v0.9.9007199254740991' }, '0.9.9007199254740990'), 'newer')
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

test('CHECK-08 pacote ausente, duplicado ou divergente da assinatura não gera oferta', () => {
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

test('CHECK-10 o prazo da API impede novas requisições inclusive manuais até vencer', async () => {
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
