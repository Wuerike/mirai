import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { signDistribution, verifyDistribution } from '../packaging/manifest.mjs'
import { readOffer } from '../src/updates/manifest.ts'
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
